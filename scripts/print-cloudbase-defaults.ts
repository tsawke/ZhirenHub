import { defaultQuestionnaireDefinition } from "../packages/contracts/src/questionnaire";
import { ADMIN_SYSTEM_ROLE_PERMISSIONS } from "../packages/contracts/src/rbac";
import { createDefaultRuntimeConfiguration } from "../packages/contracts/src/runtimeConfig";
import { defaultMatchingConfiguration } from "../packages/matching/src";

const cohort = process.env.CURRENT_FRESHMAN_COHORT || "2026";

process.stdout.write(
  JSON.stringify({
    questionnaire: {
      ...defaultQuestionnaireDefinition,
      cohort,
      status: "PUBLISHED"
    },
    matching: {
      ...defaultMatchingConfiguration,
      cohort,
      status: "PUBLISHED"
    },
    features: {
      key: "feature-flags",
      roommateMatching: true,
      organizations: false,
      workRecords: false,
      files: false,
      notifications: false
    },
    runtime: {
      ...createDefaultRuntimeConfiguration(cohort),
      key: "runtime-config-1"
    },
    dormAreas: [
      { areaId: "hupan", name: "湖畔", cohort, capacity: 208, groupLimit: 52, enabled: true, order: 0 },
      { areaId: "liyuan", name: "荔园2栋", cohort, capacity: 45, groupLimit: 9, enabled: true, order: 1 }
    ],
    adminRoles: Object.entries(ADMIN_SYSTEM_ROLE_PERMISSIONS).map(([systemRole, permissions]) => ({
      id: `system-role-${systemRole.toLowerCase()}`,
      name: systemRole,
      systemRole,
      permissions,
      isSystem: true
    }))
  })
);
