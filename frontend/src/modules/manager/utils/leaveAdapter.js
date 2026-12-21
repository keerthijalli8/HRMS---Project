export function toManagerLeaveRequest(request) {
  const status = String(request?.status || 'Pending');
  const mappedStatus =
    status === 'Approved'
      ? 'Approved by Admin'
      : status === 'Rejected'
        ? 'Rejected by Admin'
        : status === 'Cancelled'
          ? 'Withdrawn'
          : 'Pending Admin Approval';
  const startDate = request?.fromDate || request?.startDate || '';
  const endDate = request?.toDate || request?.endDate || startDate;
  const days = Number(request?.days || request?.daysCount || 1);

  return {
    id: request.id,
    type: request.leaveType || request.type || 'Leave',
    startDate,
    endDate,
    datesFormatted: startDate === endDate ? startDate : `${startDate} – ${endDate}`,
    duration: `${days} day${days === 1 ? '' : 's'}`,
    dayMode: 'Full Day',
    reason: request.reason || 'Personal leave request',
    interimLead: 'Department Lead',
    status: mappedStatus,
    appliedAt: request.appliedOn || request.createdAt || 'Just now',
    routedTo: 'Authorized HR / Admin',
    adminNote: request.reviewComment || request.approvalNote || '',
    adminReviewedAt: request.reviewedAt || null,
  };
}

export function toManagerLeaveBalances(balances) {
  return {
    casual: {
      remaining: Number(balances?.casual?.available ?? 0),
      total: Number(balances?.casual?.total ?? 0),
      used: Number(balances?.casual?.used ?? 0),
    },
    sick: {
      remaining: Number(balances?.sick?.available ?? 0),
      total: Number(balances?.sick?.total ?? 0),
      used: Number(balances?.sick?.used ?? 0),
    },
    earned: {
      remaining: Number(balances?.earned?.available ?? 0),
      total: Number(balances?.earned?.total ?? 0),
      used: Number(balances?.earned?.used ?? 0),
    },
  };
}

export function mapManagerQueueLeave(item) {
  const startDate = item?.startDate || item?.fromDate || '';
  const endDate = item?.endDate || item?.toDate || startDate;
  const daysNum = Number(item?.days ?? item?.daysCount ?? 1);
  return {
    id: item?.id,
    employeeId: item?.employeeId,
    name: item?.employeeName || item?.employeeId || 'Employee',
    role: item?.role || item?.designation || 'Employee',
    department: item?.department || 'General',
    type: item?.leaveType || 'Leave',
    startDate,
    endDate,
    dates: startDate === endDate ? startDate : `${startDate} – ${endDate}`,
    days: `${daysNum} day${daysNum === 1 ? '' : 's'}`,
    daysCount: daysNum,
    reason: item?.reason || item?.appliedReason || 'No reason provided',
    status: item?.status || 'Pending',
    reviewComment: item?.reviewComment || '',
    reviewedAt: item?.reviewedAt || null,
    badgeType: 'leave',
  };
}
