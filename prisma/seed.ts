import { PrismaClient } from "@prisma/client";
import { createHmac } from "node:crypto";
import {
  ADMIN_SYSTEM_ROLE_PERMISSIONS,
  createDefaultRuntimeConfiguration,
  defaultQuestionnaireDefinition,
  defaultVisibility,
  normalizeRoommateAnswers
} from "../packages/contracts/src/index";
import { defaultMatchingConfiguration } from "../packages/matching/src/index";
import { hashFreshmanActivationCode } from "../apps/api/src/services/freshmanVerification";

const prisma = new PrismaClient();

const now = new Date();

const matchingWeights = {
  schedule: 30,
  lifestyle: 25,
  environment: 15,
  dormArea: 8,
  interests: 10,
  academics: 7,
  personality: 5
};

const users = [
  ["user-lin-xiaoran", "测试1", "STUDENT", "ordinary-student-1", "普通学生：测试1"],
  ["user-chen-yuhang", "测试2", "STUDENT", "ordinary-student-2", "普通学生：测试2"],
  ["user-zhou-qing", "测试3", "STUDENT", "department-lead", "学生组织部长：测试3"],
  ["user-xu-anran", "测试4", "STUDENT", "org-owner", "学生组织负责人：测试4"],
  ["user-demo-admin", "Demo Admin", "PLATFORM_ADMIN", "platform-admin", "平台管理员：Demo Admin"],
  ["user-he-mu", "测试5", "STUDENT", "student", "Demo 学生"],
  ["user-tang-yue", "测试6", "STUDENT", "student", "Demo 学生"],
  ["user-luo-ning", "测试7", "STUDENT", "student", "Demo 学生"],
  ["user-sun-yi", "测试8", "STUDENT", "student", "Demo 学生"],
  ["user-qin-zhi", "测试9", "STUDENT", "student", "Demo 学生"],
  ["user-guo-ran", "测试10", "STUDENT", "student", "Demo 学生"],
  ["user-jiang-nan", "测试11", "STUDENT", "student", "Demo 学生"],
  ["user-liang-yu", "测试12", "STUDENT", "student", "Demo 学生"],
  ["user-yang-fan", "测试13", "STUDENT", "student", "Demo 学生"],
  ["user-wen-ke", "测试14", "STUDENT", "student", "Demo 学生"],
  ["user-zhao-xin", "赵昕", "PLATFORM_MODERATOR", "moderator", "平台协管：赵昕"],
  [
    "user-freshman-verification",
    "新生认证测试",
    "STUDENT",
    "freshman-verification-test",
    "未认证新生测试身份"
  ]
] as const;

const profileTemplates = [
  {
    userId: "user-lin-xiaoran",
    nickname: "测试1",
    grade: "2025",
    major: "计算机科学与技术",
    intendedMajor: "计算机科学与技术",
    intro: "偏安静的早起型同学，喜欢把事情提前安排好。当前展示内容为原型演示数据。",
    preferredAreas: ["荔园", "湖畔"],
    acceptableAreas: ["荔园", "湖畔"],
    targetRoomSize: 4,
    weekdayWake: "07:00",
    weekendWake: "08:00",
    weekdaySleep: "23:00",
    weekendSleep: "23:30",
    lightsOut: "23:20",
    tidiness: 5,
    cleaningFrequency: "每周两次",
    noiseSensitivity: 4,
    lightSensitivity: 4,
    acTemperature: 25,
    acceptsSpeaker: false,
    gamesInDorm: false,
    interestTags: ["阅读", "跑步", "电影"],
    socialEnergy: 3,
    studyAtmosphere: "安静学习",
    personalityType: "INFJ",
    conflictStyle: "及时沟通"
  },
  {
    userId: "user-chen-yuhang",
    nickname: "测试2",
    grade: "2025",
    major: "电子与计算机工程",
    intendedMajor: "电子与计算机工程",
    intro: "夜间效率更高，但会尽量使用耳机并控制音量。当前展示内容为原型演示数据。",
    preferredAreas: ["湖畔"],
    acceptableAreas: ["湖畔"],
    targetRoomSize: 4,
    weekdayWake: "09:30",
    weekendWake: "10:30",
    weekdaySleep: "01:20",
    weekendSleep: "02:10",
    lightsOut: "00:30",
    tidiness: 3,
    cleaningFrequency: "每周一次",
    noiseSensitivity: 2,
    lightSensitivity: 2,
    acTemperature: 23,
    acceptsSpeaker: false,
    gamesInDorm: true,
    interestTags: ["游戏", "科幻", "羽毛球"],
    socialEnergy: 4,
    studyAtmosphere: "灵活安排",
    personalityType: "ENTP",
    conflictStyle: "当面说明"
  },
  {
    userId: "user-zhou-qing",
    nickname: "测试3",
    grade: "2024",
    major: "金融工程",
    intendedMajor: "金融工程",
    intro: "组织工作比较多，希望室友能理解偶尔会议较晚。当前展示内容为原型演示数据。",
    preferredAreas: ["湖畔"],
    acceptableAreas: ["湖畔", "荔园"],
    targetRoomSize: 4,
    weekdayWake: "07:40",
    weekendWake: "08:30",
    weekdaySleep: "23:40",
    weekendSleep: "00:20",
    lightsOut: "23:50",
    tidiness: 4,
    cleaningFrequency: "每周一次",
    noiseSensitivity: 3,
    lightSensitivity: 3,
    acTemperature: 24,
    acceptsSpeaker: false,
    gamesInDorm: false,
    interestTags: ["辩论", "公益", "长跑"],
    socialEnergy: 4,
    studyAtmosphere: "互相督促",
    personalityType: "ENFJ",
    conflictStyle: "先冷静再沟通"
  },
  {
    userId: "user-xu-anran",
    nickname: "测试4",
    grade: "2023",
    major: "生物医学工程",
    intendedMajor: "生物医学工程",
    intro: "作息稳定，重视公共空间整洁和边界感。当前展示内容为原型演示数据。",
    preferredAreas: ["荔园"],
    acceptableAreas: ["荔园", "湖畔"],
    targetRoomSize: 2,
    weekdayWake: "07:20",
    weekendWake: "08:20",
    weekdaySleep: "23:10",
    weekendSleep: "23:50",
    lightsOut: "23:20",
    tidiness: 5,
    cleaningFrequency: "每两天",
    noiseSensitivity: 5,
    lightSensitivity: 4,
    acTemperature: 26,
    acceptsSpeaker: false,
    gamesInDorm: false,
    interestTags: ["古典音乐", "摄影", "游泳"],
    socialEnergy: 2,
    studyAtmosphere: "安静学习",
    personalityType: "ISTJ",
    conflictStyle: "书面约定"
  },
  {
    userId: "user-he-mu",
    nickname: "测试5",
    grade: "2025",
    major: "数学与应用数学",
    intendedMajor: "数学与应用数学",
    intro: "喜欢白板推题，也喜欢一起吃饭。当前展示内容为原型演示数据。",
    preferredAreas: ["湖畔"],
    acceptableAreas: ["湖畔"],
    targetRoomSize: 4,
    weekdayWake: "08:10",
    weekendWake: "09:00",
    weekdaySleep: "00:10",
    weekendSleep: "00:30",
    lightsOut: "00:00",
    tidiness: 4,
    cleaningFrequency: "每周一次",
    noiseSensitivity: 3,
    lightSensitivity: 3,
    acTemperature: 24,
    acceptsSpeaker: false,
    gamesInDorm: false,
    interestTags: ["数学", "桌游", "阅读"],
    socialEnergy: 3,
    studyAtmosphere: "互相督促",
    personalityType: "INTP",
    conflictStyle: "理性讨论"
  },
  {
    userId: "user-tang-yue",
    nickname: "测试6",
    grade: "2026",
    major: "材料科学",
    intendedMajor: "材料科学",
    intro: "希望宿舍像轻量的学习小组，也能保持轻松氛围。当前展示内容为原型演示数据。",
    preferredAreas: ["湖畔"],
    acceptableAreas: ["湖畔"],
    targetRoomSize: 4,
    weekdayWake: "08:00",
    weekendWake: "09:20",
    weekdaySleep: "23:50",
    weekendSleep: "00:40",
    lightsOut: "00:00",
    tidiness: 4,
    cleaningFrequency: "每周一次",
    noiseSensitivity: 4,
    lightSensitivity: 3,
    acTemperature: 25,
    acceptsSpeaker: false,
    gamesInDorm: false,
    interestTags: ["手作", "电影", "志愿服务"],
    socialEnergy: 3,
    studyAtmosphere: "安静学习",
    personalityType: "ISFJ",
    conflictStyle: "提前说明"
  },
  {
    userId: "user-luo-ning",
    nickname: "测试7",
    grade: "2024",
    major: "物理学",
    intendedMajor: "物理学",
    intro: "对声音比较敏感，偏好低打扰环境。当前展示内容为原型演示数据。",
    preferredAreas: ["荔园"],
    acceptableAreas: ["荔园"],
    targetRoomSize: 2,
    weekdayWake: "06:50",
    weekendWake: "07:50",
    weekdaySleep: "22:50",
    weekendSleep: "23:20",
    lightsOut: "23:00",
    tidiness: 5,
    cleaningFrequency: "每两天",
    noiseSensitivity: 5,
    lightSensitivity: 5,
    acTemperature: 26,
    acceptsSpeaker: false,
    gamesInDorm: false,
    interestTags: ["物理", "阅读", "瑜伽"],
    socialEnergy: 2,
    studyAtmosphere: "安静学习",
    personalityType: "INTJ",
    conflictStyle: "先写清楚"
  },
  {
    userId: "user-sun-yi",
    nickname: "测试8",
    grade: "2025",
    major: "环境科学",
    intendedMajor: "环境科学",
    intro: "运动和户外活动多，宿舍里尽量不打扰别人。当前展示内容为原型演示数据。",
    preferredAreas: ["湖畔"],
    acceptableAreas: ["湖畔"],
    targetRoomSize: 4,
    weekdayWake: "07:10",
    weekendWake: "08:10",
    weekdaySleep: "23:30",
    weekendSleep: "00:10",
    lightsOut: "23:40",
    tidiness: 3,
    cleaningFrequency: "每周一次",
    noiseSensitivity: 2,
    lightSensitivity: 2,
    acTemperature: 22,
    acceptsSpeaker: true,
    gamesInDorm: false,
    interestTags: ["骑行", "徒步", "摄影"],
    socialEnergy: 4,
    studyAtmosphere: "灵活安排",
    personalityType: "ESFP",
    conflictStyle: "轻松沟通"
  },
  {
    userId: "user-qin-zhi",
    nickname: "测试9",
    grade: "2026",
    major: "化学",
    intendedMajor: "化学",
    intro: "有固定整理习惯，希望公共区域物品归位。当前展示内容为原型演示数据。",
    preferredAreas: ["荔园", "湖畔"],
    acceptableAreas: ["荔园", "湖畔"],
    targetRoomSize: 4,
    weekdayWake: "07:30",
    weekendWake: "08:30",
    weekdaySleep: "23:20",
    weekendSleep: "00:00",
    lightsOut: "23:30",
    tidiness: 5,
    cleaningFrequency: "每天简单整理",
    noiseSensitivity: 4,
    lightSensitivity: 4,
    acTemperature: 25,
    acceptsSpeaker: false,
    gamesInDorm: false,
    interestTags: ["化学", "烘焙", "阅读"],
    socialEnergy: 3,
    studyAtmosphere: "安静学习",
    personalityType: "ISFP",
    conflictStyle: "提前提醒"
  },
  {
    userId: "user-guo-ran",
    nickname: "测试10",
    grade: "2024",
    major: "机械工程",
    intendedMajor: "机械工程",
    intro: "喜欢动手项目，晚间可能做轻量建模但会戴耳机。当前展示内容为原型演示数据。",
    preferredAreas: ["湖畔"],
    acceptableAreas: ["湖畔"],
    targetRoomSize: 4,
    weekdayWake: "08:40",
    weekendWake: "10:00",
    weekdaySleep: "00:50",
    weekendSleep: "01:30",
    lightsOut: "00:40",
    tidiness: 3,
    cleaningFrequency: "每周一次",
    noiseSensitivity: 2,
    lightSensitivity: 2,
    acTemperature: 22,
    acceptsSpeaker: false,
    gamesInDorm: true,
    interestTags: ["机器人", "游戏", "篮球"],
    socialEnergy: 4,
    studyAtmosphere: "灵活安排",
    personalityType: "ESTP",
    conflictStyle: "直接沟通"
  },
  {
    userId: "user-jiang-nan",
    nickname: "测试11",
    grade: "2025",
    major: "统计学",
    intendedMajor: "统计学",
    intro: "喜欢规律生活和数据可视化，能接受适度社交。当前展示内容为原型演示数据。",
    preferredAreas: ["湖畔", "荔园"],
    acceptableAreas: ["湖畔", "荔园"],
    targetRoomSize: 4,
    weekdayWake: "07:50",
    weekendWake: "09:00",
    weekdaySleep: "23:40",
    weekendSleep: "00:20",
    lightsOut: "23:50",
    tidiness: 4,
    cleaningFrequency: "每周一次",
    noiseSensitivity: 3,
    lightSensitivity: 3,
    acTemperature: 24,
    acceptsSpeaker: false,
    gamesInDorm: false,
    interestTags: ["数据", "电影", "羽毛球"],
    socialEnergy: 3,
    studyAtmosphere: "互相督促",
    personalityType: "ISTP",
    conflictStyle: "列清单沟通"
  }
];

function json(value: unknown) {
  return JSON.stringify(value);
}

const areaIdByLabel: Record<string, string> = {
  荔园: "liyuan",
  湖畔: "hupan"
};

function hashCampusEmail(email: string) {
  const pepper = process.env.CAMPUS_EMAIL_HASH_PEPPER ?? "zhirenhub-local-email-pepper";
  return createHmac("sha256", pepper).update(email.trim().toLocaleLowerCase()).digest("hex");
}

function demoCampusEmail(index: number) {
  return `${String(12610001 + index)}@mail.sustech.edu.cn`;
}

function demoPhone(index: number) {
  return `139${String(index + 1).padStart(8, "0")}`;
}

function hashPhone(phone: string) {
  const pepper = process.env.FRESHMAN_PHONE_HASH_PEPPER ?? "zhirenhub-local-phone-pepper";
  return createHmac("sha256", pepper).update(`PHONE:${phone}`).digest("hex");
}

function demoIdCard(index: number) {
  const factors = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const checksums = ["1", "0", "X", "9", "8", "7", "6", "5", "4", "3", "2"];
  const day = String((index % 27) + 1).padStart(2, "0");
  const sequence = String((index % 998) + 1).padStart(3, "0");
  const base = `990000200801${day}${sequence}`;
  const checksum =
    checksums[
      base.split("").reduce((sum, value, position) => sum + Number(value) * factors[position]!, 0) % 11
    ]!;
  return `${base}${checksum}`;
}

function hashIdCard(idCardNumber: string) {
  const pepper = process.env.FRESHMAN_ID_CARD_HASH_PEPPER ?? "zhirenhub-local-id-card-pepper";
  return createHmac("sha256", pepper).update(`ID_CARD:${idCardNumber}`).digest("hex");
}

function hashAdminIdentity(type: "CAMPUS_EMAIL" | "WECHAT", value: string) {
  const pepper =
    process.env.ADMIN_IDENTITY_HASH_PEPPER ??
    process.env.CAMPUS_EMAIL_HASH_PEPPER ??
    "zhirenhub-local-admin-identity-pepper";
  return createHmac("sha256", pepper).update(`${type}:${value.trim().toLocaleLowerCase()}`).digest("hex");
}

function toV2Answer(answer: (typeof profileTemplates)[number]) {
  const normalized = normalizeRoommateAnswers(answer);
  return {
    ...normalized,
    grade: "2026",
    province: "广东省",
    gender: "MALE" as const,
    residentialCollege: "致仁书院",
    preferredAreas: [...new Set(answer.preferredAreas.map((area) => areaIdByLabel[area] ?? area))],
    acceptableAreas: [...new Set(answer.acceptableAreas.map((area) => areaIdByLabel[area] ?? area))]
  };
}

async function clearDatabase() {
  await prisma.adminChangeSnapshot.deleteMany();
  await prisma.exportJob.deleteMany();
  await prisma.allocationProposalGroup.deleteMany();
  await prisma.allocationProposal.deleteMany();
  await prisma.dormArea.deleteMany();
  await prisma.matchingConfigVersion.deleteMany();
  await prisma.questionnaireConfigVersion.deleteMany();
  await prisma.adminRoleBinding.deleteMany();
  await prisma.adminSession.deleteMany();
  await prisma.adminAccount.deleteMany();
  await prisma.adminRole.deleteMany();
  await prisma.adminQualificationCode.deleteMany();
  await prisma.filePermission.deleteMany();
  await prisma.fileAsset.deleteMany();
  await prisma.fileFolder.deleteMany();
  await prisma.workRecordParticipant.deleteMany();
  await prisma.workRecord.deleteMany();
  await prisma.organizationJoinRequest.deleteMany();
  await prisma.organizationMembership.deleteMany();
  await prisma.organizationDepartment.deleteMany();
  await prisma.organization.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.userReport.deleteMany();
  await prisma.userBlock.deleteMany();
  await prisma.userFavorite.deleteMany();
  await prisma.roommateGroupMember.deleteMany();
  await prisma.roommateGroup.deleteMany();
  await prisma.matchInvitation.deleteMany();
  await prisma.matchSnapshot.deleteMany();
  await prisma.roommateProfile.deleteMany();
  await prisma.freshmanActivationCode.deleteMany();
  await prisma.freshmanVerificationReview.deleteMany();
  await prisma.emailVerificationChallenge.deleteMany();
  await prisma.freshmanEligibility.deleteMany();
  await prisma.consentRecord.deleteMany();
  await prisma.authIdentity.deleteMany();
  await prisma.studentIdentity.deleteMany();
  await prisma.studentProfile.deleteMany();
  await prisma.systemSetting.deleteMany();
  await prisma.user.deleteMany();
}

async function seedUsers() {
  await prisma.user.createMany({
    data: users.map(([id, displayName, role, demoLabel], index) => ({
      id,
      displayName,
      role,
      demoLabel,
      status: "ACTIVE",
      avatarSeed: `avatar-${index + 1}`,
      isDemo: true
    }))
  });

  await prisma.studentProfile.createMany({
    data: users.map(([id, displayName], index) => ({
      ...(id === "user-freshman-verification"
        ? {
            verificationStatus: "UNVERIFIED",
            campusEmailHash: null,
            campusEmailMasked: null,
            freshmanCohort: null,
            verifiedAt: null
          }
        : {
            verificationStatus: "DEMO_VERIFIED",
            campusEmailHash: hashCampusEmail(demoCampusEmail(index)),
            campusEmailMasked: `20******@mail.sustech.edu.cn`,
            realName: displayName,
            phoneLast4: demoPhone(index).slice(-4),
            verificationMethod: "DEMO",
            freshmanCohort: "2026",
            verifiedAt: now
          }),
      id: `student-profile-${index + 1}`,
      userId: id,
      grade: id === "user-freshman-verification" ? null : "2026",
      province: id === "user-freshman-verification" ? null : "广东省",
      gender: id === "user-freshman-verification" ? null : "MALE",
      college: ["理学院", "工学院", "商学院", "医学院"][index % 4]!,
      residentialCollege: "致仁书院",
      major: ["计算机科学与技术", "电子与计算机工程", "金融工程", "生物医学工程"][index % 4]!,
      intendedMajor: ["计算机科学与技术", "统计学", "材料科学", "环境科学"][index % 4]!,
      intro: `${displayName} 的 Demo 资料。当前展示内容为原型演示数据。`,
      contactSettingsJson: json({
        methods: [
          { type: "WECHAT", value: `demo_${id.replace("user-", "")}` },
          { type: "QQ", value: `20${String(index + 1).padStart(7, "0")}` },
          { type: "PHONE", value: `demo-phone-${String(index + 1).padStart(4, "0")}` }
        ],
        preferredType: "WECHAT",
        visibility: "VERIFIED_FRESHMEN",
        consentedAt: id === "user-freshman-verification" ? null : now.toISOString()
      })
    }))
  });

  await prisma.studentIdentity.createMany({
    data: users
      .filter(([id]) => id !== "user-freshman-verification")
      .map(([id, displayName], index) => {
        const studentNumber = String(12610001 + index);
        const phone = demoPhone(index);
        const idCardNumber = demoIdCard(index);
        return {
          id: `student-identity-${index + 1}`,
          userId: id,
          studentNumber,
          realName: displayName,
          campusEmailHash: hashCampusEmail(`${studentNumber}@mail.sustech.edu.cn`),
          campusEmailMasked: `${studentNumber.slice(0, 2)}****${studentNumber.slice(-2)}@mail.sustech.edu.cn`,
          phoneHash: hashPhone(phone),
          phoneLast4: phone.slice(-4),
          idCardHash: hashIdCard(idCardNumber),
          idCardLast4: idCardNumber.slice(-4),
          cohort: "2026",
          verificationMethod: "DEMO",
          status: "ACTIVE",
          verifiedAt: now
        };
      })
  });

  await prisma.freshmanEligibility.createMany({
    data: users.map(([, displayName], index) => {
      const phone = demoPhone(index);
      const idCardNumber = demoIdCard(index);
      const boundUserId = users[index]![0] === "user-freshman-verification" ? null : users[index]![0];
      return {
        id: `freshman-eligibility-${index + 1}`,
        studentNumber: String(12610001 + index),
        realName: displayName,
        nameNormalized: displayName.replace(/\s+/gu, ""),
        emailHash: hashCampusEmail(demoCampusEmail(index)),
        phoneHash: hashPhone(phone),
        phoneLast4: phone.slice(-4),
        idCardHash: hashIdCard(idCardNumber),
        idCardLast4: idCardNumber.slice(-4),
        cohort: "2026",
        residentialCollege: "致仁书院",
        active: true,
        boundUserId,
        boundAt: boundUserId ? now : null,
        source: "DEMO"
      };
    })
  });

  await prisma.freshmanActivationCode.create({
    data: {
      id: "freshman-activation-demo",
      eligibilityId: `freshman-eligibility-${users.length}`,
      studentNumber: String(12610000 + users.length),
      realName: "新生认证测试",
      nameNormalized: "新生认证测试",
      cohort: "2026",
      codeHash: hashFreshmanActivationCode(
        "ZH26-ABCD-EFGH-JKLM",
        process.env.OTP_HASH_SECRET ?? "zhirenhub-local-otp-secret"
      ),
      status: "ACTIVE",
      maxUses: 1,
      useCount: 0,
      expiresAt: new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000),
      createdById: "user-demo-admin",
      reason: "本地演示备用认证"
    }
  });

  await prisma.authIdentity.createMany({
    data: users.map(([id], index) => ({
      id: `auth-${index + 1}`,
      userId: id,
      provider: "DEV_DEMO",
      providerUserId: `demo-${index + 1}`
    }))
  });

  await prisma.consentRecord.createMany({
    data: users.flatMap(([id], index) => {
      const records = [
        {
          id: `consent-service-${index + 1}`,
          userId: id,
          policyKey: "user_service_agreement",
          policyVersion: "2026-08-03",
          acceptedAt: now
        },
        {
          id: `consent-privacy-${index + 1}`,
          userId: id,
          policyKey: "privacy_policy",
          policyVersion: "2026-08-03",
          acceptedAt: now
        }
      ];
      if (id !== "user-freshman-verification")
        records.push({
          id: `consent-roommate-${index + 1}`,
          userId: id,
          policyKey: "roommate_matching",
          policyVersion: "0.5.0",
          acceptedAt: now
        });
      return records;
    })
  });
}

async function seedRoommateProfiles() {
  await prisma.roommateProfile.createMany({
    data: profileTemplates.map((answer, index) => ({
      id: `roommate-profile-${index + 1}`,
      userId: answer.userId,
      status: "PUBLISHED",
      nickname: answer.nickname,
      schemaVersion: 2,
      answersJson: json({ ...toV2Answer(answer), avatarSeed: `profile-${index + 1}` }),
      visibilityJson: json(defaultVisibility),
      lockedGroupId: null,
      publishedAt: now
    }))
  });

  const statusCycle = ["PENDING", "ACCEPTED", "REJECTED", "WITHDRAWN"];
  const roommateUserIds = profileTemplates.map((profile) => profile.userId);
  const invitations = Array.from({ length: 30 }, (_, index) => {
    const requesterId = roommateUserIds[index % roommateUserIds.length]!;
    const recipientId = roommateUserIds[(index * 3 + 2) % roommateUserIds.length]!;
    return {
      id: `invite-${index + 1}`,
      requesterId,
      recipientId:
        requesterId === recipientId ? roommateUserIds[(index + 1) % roommateUserIds.length]! : recipientId,
      status: statusCycle[index % statusCycle.length]!,
      message: "你好，我觉得我们的作息和宿舍偏好比较接近，可以互相了解一下。Demo 数据。",
      respondedAt: index % statusCycle.length === 0 ? null : now
    };
  });
  await prisma.matchInvitation.createMany({ data: invitations });

  await prisma.userFavorite.createMany({
    data: [
      ["user-lin-xiaoran", "user-jiang-nan"],
      ["user-lin-xiaoran", "user-he-mu"],
      ["user-chen-yuhang", "user-guo-ran"],
      ["user-zhou-qing", "user-jiang-nan"]
    ].map(([ownerId, targetId], index) => ({
      id: `favorite-${index + 1}`,
      ownerId,
      targetId
    }))
  });

  await prisma.userBlock.create({
    data: {
      id: "block-1",
      ownerId: "user-luo-ning",
      targetId: "user-sun-yi",
      reason: "Demo：偏好差异较大，不再推荐"
    }
  });
}

async function seedOrganizations() {
  const organizations = [
    {
      id: "org-student-union",
      name: "致仁书院学生会",
      englishName: "Zhiren Student Union Demo",
      shortName: "学生会",
      description: "Demo 组织：面向书院同学的学生服务和活动协作示例，不代表真实官方信息。",
      type: "STUDENT_ORG",
      scope: "致仁书院 Demo",
      contact: "demo-union@zhirenhub.test",
      recruitmentStatus: "OPEN",
      logoSeed: "union",
      themeColor: "#1F6F5F"
    },
    {
      id: "org-orchestra",
      name: "致仁书院管弦乐团",
      englishName: "Zhiren Orchestra Demo",
      shortName: "管弦乐团",
      description: "Demo 组织：音乐排练、演出协作和志愿支持示例。",
      type: "ARTS",
      scope: "校园 Demo",
      contact: "demo-orchestra@zhirenhub.test",
      recruitmentStatus: "OPEN",
      logoSeed: "orchestra",
      themeColor: "#B87920"
    },
    {
      id: "org-volunteer",
      name: "校园公益社团示例",
      englishName: "Campus Volunteer Demo",
      shortName: "公益社",
      description: "Demo 组织：公益项目、志愿服务和培训记录示例。",
      type: "VOLUNTEER",
      scope: "校园 Demo",
      contact: "demo-volunteer@zhirenhub.test",
      recruitmentStatus: "LIMITED",
      logoSeed: "volunteer",
      themeColor: "#2E7D5B"
    },
    {
      id: "org-academic",
      name: "学术交流社团示例",
      englishName: "Academic Exchange Demo",
      shortName: "学术社",
      description: "Demo 组织：读书会、讲座和学术分享协作示例。",
      type: "ACADEMIC",
      scope: "校园 Demo",
      contact: "demo-academic@zhirenhub.test",
      recruitmentStatus: "OPEN",
      logoSeed: "academic",
      themeColor: "#174F45"
    }
  ];
  await prisma.organization.createMany({ data: organizations });

  const departments = [
    ["dept-union-office", "org-student-union", "秘书处"],
    ["dept-union-publicity", "org-student-union", "宣传部"],
    ["dept-orchestra-strings", "org-orchestra", "弦乐声部"],
    ["dept-orchestra-stage", "org-orchestra", "舞台事务"],
    ["dept-volunteer-project", "org-volunteer", "项目部"],
    ["dept-academic-events", "org-academic", "活动部"]
  ] as const;
  await prisma.organizationDepartment.createMany({
    data: departments.map(([id, organizationId, name]) => ({
      id,
      organizationId,
      name,
      description: `${name} Demo 部门`
    }))
  });

  const userIds = users.map(([id]) => id);
  const membershipData = organizations.flatMap((org, orgIndex) =>
    userIds.slice(0, 10 + (orgIndex % 3)).map((userId, index) => {
      const department = departments.filter(([, organizationId]) => organizationId === org.id)[index % 2];
      return {
        id: `membership-${org.id}-${index + 1}`,
        organizationId: org.id,
        departmentId: department?.[0] ?? null,
        userId,
        role:
          index === 0
            ? "ORG_OWNER"
            : index === 1
              ? "ORG_ADMIN"
              : index === 2
                ? "DEPARTMENT_LEAD"
                : index % 5 === 0
                  ? "OBSERVER"
                  : "MEMBER",
        status: index % 9 === 0 ? "LEAVE" : "ACTIVE",
        grade: index % 2 === 0 ? "2025" : "2024",
        major: ["计算机科学与技术", "金融工程", "材料科学", "统计学"][index % 4],
        internalNote: "Demo 成员备注，仅授权管理员可见。"
      };
    })
  );
  await prisma.organizationMembership.createMany({ data: membershipData });

  await prisma.organizationJoinRequest.createMany({
    data: [
      ["join-1", "org-student-union", "user-wen-ke", "PENDING"],
      ["join-2", "org-orchestra", "user-yang-fan", "APPROVED"],
      ["join-3", "org-volunteer", "user-qin-zhi", "PENDING"]
    ].map(([id, organizationId, userId, status]) => ({
      id,
      organizationId,
      userId,
      status,
      note: "Demo 加入申请"
    }))
  });
}

async function seedWorkFilesNotifications() {
  const orgIds = ["org-student-union", "org-orchestra", "org-volunteer", "org-academic"];
  const departmentIds = [
    "dept-union-office",
    "dept-union-publicity",
    "dept-orchestra-strings",
    "dept-orchestra-stage",
    "dept-volunteer-project",
    "dept-academic-events"
  ];
  const workTypes = [
    "ACTIVITY",
    "MEETING",
    "DUTY",
    "TRAINING",
    "PROMOTION",
    "RECRUITMENT",
    "PROJECT",
    "OTHER"
  ];
  await prisma.workRecord.createMany({
    data: Array.from({ length: 20 }, (_, index) => {
      const start = new Date(now.getTime() - index * 36 * 60 * 60 * 1000);
      const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
      return {
        id: `work-${index + 1}`,
        organizationId: orgIds[index % orgIds.length]!,
        departmentId: departmentIds[index % departmentIds.length]!,
        title: `Demo 工作记录 ${index + 1}`,
        type: workTypes[index % workTypes.length]!,
        startAt: start,
        endAt: end,
        location: ["活动室 A", "线上会议", "书院公共空间", "报告厅"][index % 4],
        ownerId: users[index % users.length]![0],
        summary: "这是一条用于原型演示的工作、会议或活动记录。",
        outcome: "已完成阶段性事项。",
        followUps: "整理材料并同步给相关成员。",
        visibility: index % 3 === 0 ? "DEPARTMENT" : "ORGANIZATION",
        status: "ACTIVE",
        createdById: users[(index + 2) % users.length]![0],
        updatedById: users[(index + 3) % users.length]![0]
      };
    })
  });

  await prisma.workRecordParticipant.createMany({
    data: Array.from({ length: 40 }, (_, index) => ({
      id: `work-participant-${index + 1}`,
      workRecordId: `work-${(index % 20) + 1}`,
      userId: users[index % users.length]![0],
      role: index % 4 === 0 ? "负责人" : "参与成员"
    }))
  });

  await prisma.fileFolder.createMany({
    data: orgIds.map((organizationId, index) => ({
      id: `folder-${index + 1}`,
      organizationId,
      parentId: null,
      name: ["会议资料", "活动策划", "排练记录", "项目文档"][index]!,
      createdById: users[index]![0]
    }))
  });

  await prisma.fileAsset.createMany({
    data: Array.from({ length: 20 }, (_, index) => ({
      id: `file-${index + 1}`,
      filename: `demo-file-${index + 1}.pdf`,
      displayName: `Demo 文件 ${index + 1}.pdf`,
      mimeType: "application/pdf",
      size: 1024 * (index + 3),
      checksum: `demo-checksum-${index + 1}`,
      storageProvider: index % 5 === 0 ? "NAS_GATEWAY_STUB" : "LOCAL",
      storageKey: `demo/file-${index + 1}`,
      organizationId: orgIds[index % orgIds.length],
      folderId: `folder-${(index % 4) + 1}`,
      uploaderId: users[index % users.length]![0],
      visibility: index % 4 === 0 ? "ORGANIZATION_ADMIN" : "ORGANIZATION",
      status: index % 11 === 0 ? "DELETED" : "ACTIVE",
      metadataJson: json({ demo: true, note: "当前展示内容为原型演示数据。" })
    }))
  });

  await prisma.filePermission.createMany({
    data: Array.from({ length: 12 }, (_, index) => ({
      id: `file-permission-${index + 1}`,
      fileId: `file-${(index % 12) + 1}`,
      subjectType: "ORGANIZATION",
      subjectId: orgIds[index % orgIds.length]!,
      permission: index % 3 === 0 ? "MANAGE" : "READ"
    }))
  });

  await prisma.notification.createMany({
    data: Array.from({ length: 25 }, (_, index) => ({
      id: `notification-${index + 1}`,
      userId: users[index % users.length]![0],
      type: [
        "ROOMMATE_INVITATION",
        "INVITATION_ACCEPTED",
        "INVITATION_REJECTED",
        "GROUP_JOINED",
        "ORG_JOIN_REQUEST",
        "ORG_ROLE_CHANGED",
        "WORK_RECORD_CREATED",
        "FILE_PERMISSION_CHANGED"
      ][index % 8]!,
      title: `Demo 通知 ${index + 1}`,
      body: "当前展示内容为原型演示数据，可点击查看关联对象。",
      linkType: index % 2 === 0 ? "roommate" : "organization",
      linkId: index % 2 === 0 ? `invite-${(index % 30) + 1}` : orgIds[index % orgIds.length],
      readAt: index % 3 === 0 ? now : null
    }))
  });
}

async function seedReportsAuditSettings() {
  await prisma.userReport.createMany({
    data: Array.from({ length: 5 }, (_, index) => ({
      id: `report-${index + 1}`,
      reporterId: users[index]![0],
      targetUserId: users[index + 5]![0],
      category: ["PROFILE", "INVITATION", "MESSAGE", "OTHER"][index % 4]!,
      reason: "Demo 举报：内容可能不适合展示，需要管理员确认。",
      status: ["PENDING", "INVESTIGATING", "RESOLVED", "REJECTED", "PENDING"][index]!,
      moderatorNote: index > 1 ? "Demo 管理备注" : null
    }))
  });

  await prisma.auditLog.createMany({
    data: Array.from({ length: 10 }, (_, index) => ({
      id: `audit-${index + 1}`,
      actorId: users[index % users.length]![0],
      action: ["DEV_LOGIN", "PROFILE_UPDATE", "INVITATION_ACCEPT", "FILE_DOWNLOAD_TOKEN", "REPORT_REVIEW"][
        index % 5
      ]!,
      targetType: ["User", "RoommateProfile", "MatchInvitation", "FileAsset", "UserReport"][index % 5]!,
      targetId: `demo-target-${index + 1}`,
      metadataJson: json({ demo: true, redacted: true })
    }))
  });

  await prisma.systemSetting.createMany({
    data: [
      {
        id: "setting-matching-weights",
        key: "matching.weights",
        valueJson: json(matchingWeights),
        description: "默认舍友匹配权重，总和 100"
      },
      {
        id: "setting-feature-flags",
        key: "feature.flags",
        valueJson: json({
          roommateMatching: true,
          organizations: false,
          workRecords: false,
          files: false,
          notifications: false
        }),
        description: "用户端功能开关，0.5.0 暂时只开放宿舍匹配"
      },
      {
        id: "setting-runtime-config-1",
        key: "runtime.config.1",
        valueJson: json(createDefaultRuntimeConfiguration("2026")),
        description: "小程序云端运行配置 v1"
      },
      {
        id: "setting-dorm-claim-control-2026",
        key: "dorm.claim.control.2026",
        valueJson: json({
          cohort: "2026",
          enabled: false,
          closedMessage: "当前不在抢宿舍时间，请等待管理员开放后再锁定。"
        }),
        description: "2026 届小组抢宿舍即时开关"
      },
      {
        id: "setting-large-file-threshold",
        key: "storage.largeFileThresholdMb",
        valueJson: json({ value: 20 }),
        description: "大文件阈值，超过后走 NAS Gateway Provider Stub"
      },
      {
        id: "setting-privacy-version",
        key: "privacy.version",
        valueJson: json({ value: "2026-08-03" }),
        description: "当前隐私保护指引版本"
      },
      {
        id: "setting-root-admin-account",
        key: "admin.rootAccountId",
        valueJson: json({ accountId: "admin-account-demo" }),
        description: "受保护的最高管理员账号；正式环境由 admin:bootstrap 写入"
      }
    ]
  });

  await prisma.adminRole.createMany({
    data: Object.entries(ADMIN_SYSTEM_ROLE_PERMISSIONS).map(([systemRole, permissions]) => ({
      id: `admin-role-${systemRole.toLocaleLowerCase().replaceAll("_", "-")}`,
      name:
        {
          SUPER_ADMIN: "超级管理员",
          MATCHING_ADMIN: "匹配管理员",
          STUDENT_ADMIN: "学生管理员",
          ANALYST: "数据分析员",
          READ_ONLY_ADMIN: "只读管理员",
          AUDITOR: "审计员"
        }[systemRole] ?? systemRole,
      systemRole,
      permissionsJson: json(permissions),
      immutable: true
    }))
  });

  const demoAdminAccounts = [
    ["admin-account-demo", "user-demo-admin", "demo-admin", "SUPER_ADMIN"],
    ["admin-account-matching", "user-zhao-xin", "demo-matching", "MATCHING_ADMIN"],
    ["admin-account-students", "user-xu-anran", "demo-students", "STUDENT_ADMIN"],
    ["admin-account-analyst", "user-zhou-qing", "demo-analyst", "ANALYST"],
    ["admin-account-auditor", "user-wen-ke", "demo-auditor", "AUDITOR"]
  ] as const;
  await prisma.adminAccount.createMany({
    data: demoAdminAccounts.map(([id, userId, username]) => ({
      id,
      userId,
      username,
      passwordHash: "DEV_AUTH_BYPASS_ONLY",
      status: "ACTIVE"
    }))
  });
  await prisma.adminRoleBinding.createMany({
    data: demoAdminAccounts.map(([accountId, , , systemRole]) => ({
      id: `admin-role-binding-${systemRole.toLocaleLowerCase().replaceAll("_", "-")}`,
      accountId,
      roleId: `admin-role-${systemRole.toLocaleLowerCase().replaceAll("_", "-")}`
    }))
  });
  await prisma.authIdentity.createMany({
    data: demoAdminAccounts.map(([, userId, username], index) => ({
      id: `admin-demo-identity-${index + 1}`,
      userId,
      provider: "ADMIN_WECHAT_HMAC",
      providerUserId: hashAdminIdentity("WECHAT", username)
    }))
  });

  await prisma.questionnaireConfigVersion.create({
    data: {
      id: "questionnaire-config-0.8.0-2026",
      version: "0.8.0",
      cohort: "2026",
      status: "PUBLISHED",
      definitionJson: json(defaultQuestionnaireDefinition),
      createdById: "user-demo-admin",
      publishedById: "user-demo-admin",
      publishedAt: now
    }
  });
  await prisma.matchingConfigVersion.create({
    data: {
      id: "matching-config-0.8.0-2026",
      version: "0.8.0",
      cohort: "2026",
      status: "PUBLISHED",
      configurationJson: json(defaultMatchingConfiguration),
      createdById: "user-demo-admin",
      publishedById: "user-demo-admin",
      publishedAt: now
    }
  });
  await prisma.dormArea.createMany({
    data: [
      ["hupan", "湖畔", 52],
      ["liyuan", "荔园2栋", 9]
    ].map(([code, name, capacity], index) => ({
      id: `dorm-area-2026-${code}`,
      cohort: "2026",
      code: String(code),
      name: String(name),
      capacity: Number(capacity),
      status: "OPEN",
      sortOrder: index
    }))
  });
}

async function main() {
  await clearDatabase();
  await seedUsers();
  await seedRoommateProfiles();
  await seedOrganizations();
  await seedWorkFilesNotifications();
  await seedReportsAuditSettings();
}

main()
  .then(async () => {
    await prisma.$disconnect();
    console.log("Seeded ZhirenHub demo data.");
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
