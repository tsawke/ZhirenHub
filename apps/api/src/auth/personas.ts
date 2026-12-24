import type { DemoPersona } from "@zhiren-hub/contracts";

export const demoPersonas: DemoPersona[] = [
  {
    id: "ordinary-student-1",
    label: "普通学生",
    displayName: "测试1",
    role: "STUDENT",
    description: "体验舍友匹配、组织浏览、文件和通知"
  },
  {
    id: "ordinary-student-2",
    label: "普通学生",
    displayName: "测试2",
    role: "STUDENT",
    description: "体验不同作息和邀请处理"
  },
  {
    id: "department-lead",
    label: "学生组织部长",
    displayName: "测试3",
    role: "STUDENT",
    description: "体验部门成员管理和工作记录"
  },
  {
    id: "org-owner",
    label: "学生组织负责人",
    displayName: "测试4",
    role: "STUDENT",
    description: "体验组织工作台和成员权限"
  },
  {
    id: "platform-admin",
    label: "平台管理员",
    displayName: "Demo Admin",
    role: "PLATFORM_ADMIN",
    description: "体验管理后台、举报、审计和匹配参数"
  },
  {
    id: "freshman-verification-test",
    label: "未认证新生",
    displayName: "新生认证测试",
    role: "STUDENT",
    description: "从姓名与手机验证码开始体验完整匹配流程"
  }
];
