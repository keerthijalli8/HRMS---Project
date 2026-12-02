import { ADMIN_NAV_GROUPS } from "../../admin/components/Sidebar";
import { navItems as hrNavItems } from "../../hr/data/mockData";
import { MANAGER_NAV_GROUPS } from "../../manager/components/Rail";
import { NAV_STRUCTURE as itAdminNavigation } from "../../it-admin/components/shell/LeftRail";
import { ALL_MODULES as employeeNavigation } from "../../employee/config/navigation";
import { TEAM_LEAD_NAV_ITEMS } from "../../team-lead/components/sidebar/Sidebar";

const uniqueEntries = (entries) => {
  const normalized = entries.map((entry, index) => {
    const label = typeof entry.label === "string" ? entry.label.trim() : "";
    const route = typeof entry.route === "string" ? entry.route.trim() : "";
    const missingMetadata = [
      ...(!label ? ["label"] : []),
      ...(!route ? ["route"] : []),
    ];

    return {
      label: label || `Missing module label (${index + 1})`,
      route,
      missingMetadata,
    };
  });

  return normalized.filter((entry, index) =>
    entry.missingMetadata.length === 2 ||
    normalized.findIndex((candidate) =>
      candidate.label === entry.label && candidate.route === entry.route
    ) === index
  );
};

export const PLAN_DASHBOARDS = [
  {
    id: "Admin",
    label: "Admin",
    modules: uniqueEntries(
      ADMIN_NAV_GROUPS.flatMap((group) => group.items).map((item) => ({
        label: item.title,
        route: item.path,
      }))
    ),
  },
  {
    id: "Manager",
    label: "Manager",
    modules: uniqueEntries(
      MANAGER_NAV_GROUPS.flatMap((group) => group.items).map((item) => ({
        label: item.label,
        route: item.route,
      }))
    ),
  },
  {
    id: "HR",
    label: "HR",
    modules: uniqueEntries(
      hrNavItems.map((item) => ({
        label: item.label,
        route: `/hr${item.path}`,
      }))
    ),
  },
  {
    id: "IT Admin",
    label: "IT Admin",
    modules: uniqueEntries(
      itAdminNavigation.map((item) => ({
        label: item.label,
        route: `/it-admin/${item.id}`,
      }))
    ),
  },
  {
    id: "Team Lead",
    label: "Team Lead (TL)",
    modules: uniqueEntries(
      TEAM_LEAD_NAV_ITEMS.map((item) => ({
        label: item.label,
        route: item.path,
      }))
    ),
  },
  {
    id: "Employee",
    label: "Employee",
    modules: uniqueEntries(
      employeeNavigation.map((item) => ({
        label: item.label,
        route: item.to,
      }))
    ),
  },
];

export const PLAN_MODULES = PLAN_DASHBOARDS.flatMap((dashboard) =>
  dashboard.modules.map((module) => ({
    ...module,
    dashboard: dashboard.id,
  }))
);
