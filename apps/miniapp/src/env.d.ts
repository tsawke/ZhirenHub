/// <reference types="@tarojs/taro" />

declare namespace NodeJS {
  interface ProcessEnv {
    TARO_APP_API_BASE_URL: string;
    TARO_APP_DATA_SOURCE: "local-api" | "cloudbase";
    TARO_APP_CLOUD_ENV_ID: string;
  }
}
