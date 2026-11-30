import { employeeAccessApi } from '../../../api/client.js';

export const employmentAccessService = {
  async getStatus(employeeId, options = {}) {
    if (!employeeId) {
      throw new Error('Employee identity is required.');
    }

    const response = await employeeAccessApi.getAccessStatus(
      employeeId,
      options
    );

    if (
      !response?.success ||
      !response?.data ||
      typeof response.data.canCheckIn !== 'boolean'
    ) {
      throw new Error('Unable to verify employee access status.');
    }

    return response.data;
  },

  getRestrictionMessage(access) {
    if (!access) {
      return 'Unable to verify attendance access.';
    }

    switch (access.status) {
      case 'SUSPENDED':
        return `Your attendance access is temporarily suspended from ${
          access.startDate || 'the suspension start date'
        } to ${
          access.endDate || 'the suspension end date'
        }. Please contact your administrator.`;

      case 'TERMINATED':
        return 'Your employment access has been permanently revoked.';

      case 'INACTIVE':
        return 'Your employee account is inactive.';

      default:
        return access.canCheckIn
          ? ''
          : 'Attendance access is restricted.';
    }
  },

  async assertCanCheckIn(employeeId) {
    const access = await this.getStatus(employeeId);

    if (access.canCheckIn !== true) {
      const error = new Error(
        this.getRestrictionMessage(access)
      );

      error.code = 'ATTENDANCE_RESTRICTED';
      error.access = access;

      throw error;
    }

    return access;
  }
};

export default employmentAccessService;