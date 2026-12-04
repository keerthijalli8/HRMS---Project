export const PLATFORM_USERS_STORAGE_KEY = "hrms.superadmin.platformusers.v2";
export const PLATFORM_USERS_UPDATED_EVENT = "hrms:platform-users-updated";

const legacySeedUsers = [
  ["1001", "ananya.rao@example.com"],
  ["1002", "rohan.mehta@example.com"],
  ["1003", "kavya.iyer@example.com"],
  ["1004", "farhan.ali@example.com"],
  ["1005", "nisha.kulkarni@example.com"],
  ["1006", "vikram.desai@example.com"],
];

export function readPlatformUserRecords() {
  try {
    const records = JSON.parse(
      localStorage.getItem(PLATFORM_USERS_STORAGE_KEY) || "[]"
    );
    if (!Array.isArray(records)) return [];
    return records.filter((record) =>
      !legacySeedUsers.some(([id, email]) =>
        String(record.id) === id && record.email === email
      )
    );
  } catch (error) {
    console.error("Unable to read platform user records from browser storage.", error);
    return [];
  }
}
