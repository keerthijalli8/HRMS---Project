# Employee Suspension & Termination Module

## Architecture Flow (`UI → API → Service → DB → Enforcement`)

1. **Admin UI (`ADMIN` role only)**  
   - Opens employee profile in `frontend/src/modules/admin/pages/Employees.jsx`.
   - **Suspend** (`SuspendEmployeeModal.jsx`) sends `POST /api/admin/employees/{id}/suspend` with date range, paid/unpaid toggle, optional `backdate=true`, and reason (`>= 10` chars).
   - **Terminate** (`TerminateEmployeeModal.jsx`) requires typing the employee's exact name and calls `POST /api/admin/employees/{id}/terminate` with `last_working_date`, `termination_type`, and `reason`.
   - **Restrictions History** (`RestrictionsHistoryTab.jsx`) renders `Edit Dates` (`PATCH /api/admin/restrictions/{id}`) and `Revoke` (`POST /api/admin/restrictions/{id}/revoke`) for `ADMIN`, and opens in **read-only mode** for `HR` (`HR` dashboard `EmployeeProfileModal.jsx`).

2. **FastAPI Router & RBAC (`backend/app/routers/restrictions.py` + `app/deps.py`)**  
   - `require_role("ADMIN")` gates all write endpoints; `require_role("ADMIN", "HR")` gates read-only history; `rate_limit_checkin` protects `/api/attendance/check-in`.
   - `AppError` exception handler returns uniform errors: `{"success": false, "code": "...", "message": "..."}`.

3. **Service Layer (`backend/app/services/restrictions_service.py`)**  
   - `get_checkin_eligibility(db, employee_id, today=None)` evaluates company-timezone (`Asia/Kolkata`) rules dynamically at request time without cron flags:
     - `TERMINATED` when terminated and `today > last_working_date`.
     - `SUSPENDED` when active suspension covers `start_date <= today <= end_date`.
     - `ALLOWED` otherwise.
   - Writes run in a single DB transaction creating an `audit_logs` entry (`actor_id`, `action`, `old_value`, `new_value`, `ip_address`), reconciling `workforce.attendance_records` (`day_status='SUSPENDED'`, `payroll_deduction=not is_paid`, auto check-out if checked in today), revoking `user_sessions` + `token_version` on termination, initiating `offboarding_records`, and queueing `BackgroundTasks` notifications for the employee and HR.

4. **PostgreSQL Enforcement (`alembic/versions/20261211_01_employee_restrictions.py` & `core/database.py`)**  
   - `btree_gist` extension + GIST exclusion constraint `excl_no_overlapping_active_suspension` rejects concurrent overlapping active suspensions at the database level (`409 OVERLAPPING_SUSPENSION`).

5. **Employee Enforcement (`PunchControl.jsx`, `Overview.jsx`, `Profile.jsx`, `useAttendanceStatus.js`, `restrictionsApi.js`)**  
   - Polls `GET /api/me/attendance-status` via Axios client (with JWT bearer & `/api/v1/auth/refresh` interceptor).
   - Disables Check In when blocked, displays reason + end date, shows a read-only Profile notice, and catches `403` from direct check-in attempts by refetching eligibility.

---

## Sample cURL Requests

```bash
# 1. Suspend Employee (ADMIN)
curl -X POST http://127.0.0.1:5006/api/admin/employees/EMP-1002/suspend \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"start_date":"2026-12-12","end_date":"2026-12-15","reason":"Pending compliance investigation review.","is_paid":false}'

# 2. Edit / Extend Suspension Dates (ADMIN)
curl -X PATCH http://127.0.0.1:5006/api/admin/restrictions/1 \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"end_date":"2026-12-18","reason":"Extended pending additional review notes."}'

# 3. Revoke Suspension Early (ADMIN)
curl -X POST http://127.0.0.1:5006/api/admin/restrictions/1/revoke \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"reason":"Investigation concluded and employee cleared early."}'

# 4. Terminate Employee (ADMIN)
curl -X POST http://127.0.0.1:5006/api/admin/employees/EMP-1002/terminate \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"last_working_date":"2026-12-20","termination_type":"RESIGNATION","reason":"Formal resignation accepted and exit initiated."}'

# 5. Get Employee Restriction History (ADMIN or HR)
curl -X GET "http://127.0.0.1:5006/api/admin/employees/EMP-1002/restrictions?page=1&page_size=20" \
  -H "Authorization: Bearer $HR_TOKEN"

# 6. Check My Attendance Status (Any logged-in user)
curl -X GET http://127.0.0.1:5006/api/me/attendance-status \
  -H "Authorization: Bearer $EMPLOYEE_TOKEN"

# 7. Attendance Check-In (Blocked 403 when suspended or terminated)
curl -X POST http://127.0.0.1:5006/api/attendance/check-in \
  -H "Authorization: Bearer $EMPLOYEE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"workMode":"office"}'
```
