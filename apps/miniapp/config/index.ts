import type { UserConfigExport } from "@tarojs/cli";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

function loadEnvFile() {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "../../.env"),
    path.resolve(__dirname, "../../../.env")
  ];
  const envPath = candidates.find((candidate) => existsSync(candidate));
  if (!envPath) return;

  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed
      .slice(index + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvFile();

const config: UserConfigExport = {
  projectName: "ZhirenHub",
  date: "2026-06-21",
  designWidth: 750,
  deviceRatio: {
    640: 2.34 / 2,
    750: 1,
    828: 1.81 / 2
  },
  sourceRoot: "src",
  outputRoot: `dist/${process.env.TARO_ENV ?? "h5"}`,
  framework: "react",
  compiler: {
    type: "webpack5",
    prebundle: {
      enable: false
    }
  },
  cache: {
    enable: false
  },
  env: {
    TARO_APP_API_BASE_URL: JSON.stringify(
      process.env.TARO_APP_API_BASE_URL ?? "http://localhost:4000/api/v1"
    ),
    TARO_APP_PRIVACY_CONTACT_EMAIL: JSON.stringify(
      process.env.TARO_APP_PRIVACY_CONTACT_EMAIL ?? "verify@demoowner.com"
    ),
    TARO_APP_DATA_SOURCE: JSON.stringify(process.env.TARO_APP_DATA_SOURCE ?? "local-api"),
    TARO_APP_CLOUD_ENV_ID: JSON.stringify(process.env.TARO_APP_CLOUD_ENV_ID ?? "")
  },
  mini: {
    postcss: {
      pxtransform: {
        enable: true,
        config: {}
      },
      cssModules: {
        enable: false
      }
    },
    webpackChain(chain) {
      chain.merge({});
    }
  },
  h5: {
    publicPath: "/",
    staticDirectory: "static",
    devServer: {
      port: 10086,
      host: process.env.TARO_H5_DEV_HOST ?? "127.0.0.1"
    },
    router: {
      mode: "hash"
    }
  }
};

export default config;
