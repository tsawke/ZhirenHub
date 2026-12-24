import { PrismaClient } from "@prisma/client";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import {
  adminTotpUri,
  adminIdentityProvider,
  encryptAdminSecret,
  generateTotpSecret,
  hashAdminIdentifier,
  hashAdminPassword,
  rootAdminAccountId
} from "../apps/api/src/services/adminAuth";

const args = new Map<string, string>();
for (let index = 2; index < process.argv.length; index += 1) {
  const key = process.argv[index];
  const value = process.argv[index + 1];
  if (key?.startsWith("--") && value && !value.startsWith("--")) {
    args.set(key.slice(2), value);
    index += 1;
  }
}

const envFile = args.get("env-file");
if (envFile) {
  const envPath = resolve(envFile);
  if (!existsSync(envPath)) throw new Error(`环境文件不存在：${envPath}`);
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator < 1) continue;
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed
      .slice(separator + 1)
      .trim()
      .replace(/^['"]|['"]$/gu, "");
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

const prisma = new PrismaClient();

async function readHiddenPassword(label: string): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("非交互终端请通过 ADMIN_BOOTSTRAP_PASSWORD 提供初始密码");
  }
  stdout.write(label);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((resolve, reject) => {
    let value = "";
    const cleanup = () => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };
    const onData = (chunk: string) => {
      for (const character of chunk) {
        if (character === "\r" || character === "\n") {
          cleanup();
          resolve(value);
          return;
        }
        if (character === "\u0003") {
          cleanup();
          reject(new Error("已取消创建管理员"));
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = value.slice(0, -1);
        } else if (character >= " ") {
          value += character;
        }
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const prompt = createInterface({ input: stdin, output: stdout });
  const username = (
    args.get("username") ??
    (await prompt.question("管理员用户名（至少 3 位）："))
  )
    .trim()
    .toLocaleLowerCase();
  const displayName =
    args.get("display-name") ?? (await prompt.question("管理员显示名称："));
  prompt.close();
  const password =
    process.env.ADMIN_BOOTSTRAP_PASSWORD ??
    (await readHiddenPassword("初始密码（至少 12 位，输入不会回显）："));
  const campusEmail = (
    args.get("email") ??
    process.env.ZHIRENHUB_ROOT_ADMIN_EMAIL ??
    ""
  )
    .trim()
    .toLocaleLowerCase();
  const wechatId = (
    args.get("wechat") ??
    process.env.ZHIRENHUB_ROOT_ADMIN_WECHAT ??
    ""
  ).trim();

  if (!/^[a-z0-9._-]{3,60}$/.test(username))
    throw new Error("管理员用户名只能包含小写字母、数字、点、下划线和连字符");
  if (displayName.trim().length < 1 || displayName.trim().length > 40)
    throw new Error("显示名称长度应为 1 至 40 位");
  if (password.length < 12) throw new Error("初始密码至少需要 12 位");
  const encryptionKey = process.env.ADMIN_TOTP_ENCRYPTION_KEY;
  if (!encryptionKey || encryptionKey.length < 24)
    throw new Error("请先设置至少 24 位的 ADMIN_TOTP_ENCRYPTION_KEY");
  const identityPepper =
    process.env.ADMIN_IDENTITY_HASH_PEPPER ?? process.env.CAMPUS_EMAIL_HASH_PEPPER;
  if (!identityPepper || identityPepper.length < 24)
    throw new Error("请先设置至少 24 位的 ADMIN_IDENTITY_HASH_PEPPER 或 CAMPUS_EMAIL_HASH_PEPPER");

  const existingRootId = await rootAdminAccountId(prisma);
  const existingRoot = existingRootId
    ? await prisma.adminAccount.findUnique({ where: { id: existingRootId }, include: { user: true } })
    : null;
  const rootRequested =
    args.get("root") === "true" ||
    !existingRoot ||
    existingRoot.user.isDemo;
  if (rootRequested && !campusEmail && !wechatId)
    throw new Error("最高管理员必须通过 --email、--wechat 或对应环境变量绑定至少一种身份");
  if (campusEmail && !/^\d{8}@mail\.sustech\.edu\.cn$/u.test(campusEmail))
    throw new Error("最高管理员校园邮箱格式不正确");
  if (wechatId && !/^[a-z][a-z0-9_-]{5,31}$/iu.test(wechatId))
    throw new Error("最高管理员微信号应为 6 至 32 位，并以字母开头");
  if (rootRequested && existingRoot && !existingRoot.user.isDemo)
    throw new Error("正式最高管理员已存在，不能通过 bootstrap 覆盖");

  const existing = await prisma.adminAccount.findUnique({ where: { username } });
  if (existing) throw new Error("该管理员用户名已经存在");
  const superRole = await prisma.adminRole.findFirst({ where: { systemRole: "SUPER_ADMIN" } });
  if (!superRole) throw new Error("缺少 SUPER_ADMIN 系统角色，请先执行数据库种子或部署初始化");

  const userId = `admin-user-${Date.now()}`;
  const accountId = `admin-account-${Date.now()}`;
  const totpSecret = generateTotpSecret();
  const identities = [
    ...(campusEmail
      ? [{
          type: "CAMPUS_EMAIL" as const,
          value: campusEmail
        }]
      : []),
    ...(wechatId
      ? [{
          type: "WECHAT" as const,
          value: wechatId
        }]
      : [])
  ];
  for (const identity of identities) {
    const provider = adminIdentityProvider(identity.type);
    const providerUserId = hashAdminIdentifier(identity.type, identity.value, identityPepper);
    const duplicate = await prisma.authIdentity.findUnique({
      where: { provider_providerUserId: { provider, providerUserId } }
    });
    if (duplicate) throw new Error("该校园邮箱或微信号已经绑定其他管理员");
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.user.create({
      data: {
        id: userId,
        displayName: displayName.trim(),
        role: "STUDENT",
        status: "ACTIVE",
        isDemo: false
      }
    });
    await transaction.adminAccount.create({
      data: {
        id: accountId,
        userId,
        username,
        passwordHash: hashAdminPassword(password),
        totpSecretEncrypted: encryptAdminSecret(totpSecret, encryptionKey),
        status: "ACTIVE",
        roleBindings: {
          create: {
            id: `admin-binding-${Date.now()}`,
            roleId: superRole.id
          }
        }
      }
    });
    for (const [index, identity] of identities.entries()) {
      await transaction.authIdentity.create({
        data: {
          id: `admin-identity-${Date.now()}-${index}`,
          userId,
          provider: adminIdentityProvider(identity.type),
          providerUserId: hashAdminIdentifier(identity.type, identity.value, identityPepper)
        }
      });
    }
    if (rootRequested) {
      await transaction.systemSetting.upsert({
        where: { key: "admin.rootAccountId" },
        create: {
          id: "setting-root-admin-account",
          key: "admin.rootAccountId",
          valueJson: JSON.stringify({ accountId }),
          description: "受保护的最高管理员账号"
        },
        update: {
          valueJson: JSON.stringify({ accountId }),
          description: "受保护的最高管理员账号"
        }
      });
      await transaction.adminAccount.updateMany({
        where: {
          id: { not: accountId },
          passwordHash: "DEV_AUTH_BYPASS_ONLY",
          user: { isDemo: true }
        },
        data: { status: "DISABLED" }
      });
    }
  });

  console.log(`\n${rootRequested ? "最高管理员" : "管理员"}已创建。请立即在身份验证器中添加以下 TOTP：`);
  console.log(`Secret: ${totpSecret}`);
  console.log(`URI: ${adminTotpUri(username, totpSecret)}`);
  console.log("确认可以生成动态验证码后，清除终端历史中的上述输出。");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
