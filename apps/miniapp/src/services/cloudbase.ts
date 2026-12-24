import Taro from "@tarojs/taro";

let initialized = false;

function isPlaceholderEnvId(envId: string) {
  return /replace|your|example|xxxx|待填写|你的/.test(envId);
}

export function isCloudBaseWeapp() {
  return process.env.TARO_APP_DATA_SOURCE === "cloudbase" && Taro.getEnv() === Taro.ENV_TYPE.WEAPP;
}

export function initCloudBase() {
  if (!isCloudBaseWeapp() || initialized) return;

  const envId = process.env.TARO_APP_CLOUD_ENV_ID || "";
  const options =
    envId && !isPlaceholderEnvId(envId) ? { env: envId, traceUser: false } : { traceUser: false };

  try {
    Taro.cloud.init(options);
    initialized = true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `微信云开发初始化失败：${message || "请确认 AppID、云环境和 TARO_APP_CLOUD_ENV_ID 已配置"}`
    );
  }
}
