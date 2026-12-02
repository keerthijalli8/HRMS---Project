
import React, {
  useState,
  useEffect
} from "react";

import { Icon } from "../components/Icon.jsx";

import {
  PrimaryButton,
  SecondaryButton
} from "../components/Buttons.jsx";

import {
  getCompanyById
} from "../data/companyStore.js";

import {
  ProfilePictureModal
} from "../components/profile/ProfilePictureModal.jsx";

import {
  getAvatar,
  subscribeAvatarStore
} from "../services/avatarStore.js";

import {
  logEvent,
  diffObjects
} from "../services/auditService.js";


// ============================================================
// PROFILE DATA
// ============================================================

function getInitialProfile(user = {}) {

  const nameParts = String(user.name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return {
    firstName: user.firstName || nameParts[0] || "",
    lastName:
      user.lastName ||
      nameParts.slice(1).join(" ") ||
      "",

    employeeId:
      user.employeeId ||
      user.employee_id ||
      "",

    officialEmail: user.email || "",
    personalEmail: user.personalEmail || "",
    mobile: user.mobile || "",
    altMobile: user.altMobile || "",
    dob: user.dob || "",
    gender: user.gender || "",

    dept:
      user.dept ||
      user.department ||
      "",

    role:
      user.designation ||
      user.role ||
      "",

    systemRole: user.systemRole || "",
    companyId: user.companyId || "",
    companyName: user.companyName || "",

    reportingManager:
      user.reportingManager || "",

    joiningDate: user.joiningDate || "",
    employmentType: user.employmentType || "",

    employmentStatus:
      user.employmentStatus ||
      user.accessStatus ||
      "",

    workLocation:
      user.workLocation ||
      user.location ||
      "",

    address: user.address || "",
    city: user.city || "",
    state: user.state || "",
    country: user.country || "",
    pinCode: user.pinCode || ""
  };
}


// ============================================================
// REUSABLE PROFILE FIELD
// ============================================================

function ProfileField({
  label,
  name,
  value,
  editing = false,
  editable = false,
  onChange,
  type = "text",
  fullWidth = false,
  multiline = false,
  placeholder = "Not provided"
}) {

  const canEdit = editing && editable;

  const inputClass = `
    w-full min-h-[44px]
    rounded-xl px-3.5 py-2.5
    border border-line
    bg-surface text-ink
    text-sm outline-none
    focus:border-accent
    focus:ring-2 focus:ring-accent/20
    transition
    placeholder:text-muted
  `;

  return (
    <div className={fullWidth ? "sm:col-span-2" : ""}>

      <label
        htmlFor={`hr-profile-${name}`}
        className="block text-xs font-semibold text-muted mb-2"
      >
        {label}
      </label>

      {canEdit ? (

        multiline ? (
          <textarea
            id={`hr-profile-${name}`}
            name={name}
            rows={3}
            value={value || ""}
            onChange={onChange}
            className={inputClass}
            placeholder={placeholder}
          />
        ) : (
          <input
            id={`hr-profile-${name}`}
            type={type}
            name={name}
            value={value || ""}
            onChange={onChange}
            className={inputClass}
            placeholder={placeholder}
          />
        )

      ) : (

        <div
          id={`hr-profile-${name}`}
          className="
            min-h-[44px] px-3.5 py-3
            rounded-xl border border-line
            bg-surface2 text-ink
            text-sm font-medium
            break-words whitespace-pre-wrap
          "
        >
          {value || (
            <span className="text-muted font-normal">
              {placeholder}
            </span>
          )}
        </div>

      )}

    </div>
  );
}


// ============================================================
// REUSABLE SECTION
// ============================================================

function ProfileSection({
  title,
  description,
  icon,
  children
}) {

  return (
    <section className="
      w-full rounded-2xl
      border border-line
      bg-surface shadow-sm
      overflow-hidden
    ">

      <div className="
        flex items-center gap-3
        px-5 py-4 border-b border-line
      ">

        <div className="
          w-10 h-10 rounded-xl
          bg-accent/10 text-accent
          border border-accent/20
          flex items-center justify-center
          shrink-0
        ">
          <Icon
            name={icon}
            className="w-5 h-5"
          />
        </div>

        <div>
          <h2 className="
            font-display font-bold
            text-base text-ink
          ">
            {title}
          </h2>

          <p className="text-xs text-muted mt-1">
            {description}
          </p>
        </div>

      </div>

      <div className="
        p-5 grid grid-cols-1
        sm:grid-cols-2 gap-5
      ">
        {children}
      </div>

    </section>
  );
}


// ============================================================
// MAIN PROFILE PAGE
// ============================================================

export const MyProfileView = ({
  currentUser,
  onUpdateUser,
  onTriggerToast,
  onNavigate,
  onSignOut
}) => {

  const employeeKey =
    currentUser?.employeeId ||
    currentUser?.employee_id ||
    currentUser?.id ||
    currentUser?.name;

  const [isEditing, setIsEditing] =
    useState(false);

  const [isPhotoModalOpen, setIsPhotoModalOpen] =
    useState(false);

  const [profileData, setProfileData] =
    useState(() => getInitialProfile(currentUser));

  const [tempData, setTempData] =
    useState(() => getInitialProfile(currentUser));

  const [avatarUrl, setAvatarUrl] =
    useState(() =>
      currentUser?.avatarUrl ||
      getAvatar(employeeKey)
    );


  // Synchronize profile information

  useEffect(() => {

    const nextProfile =
      getInitialProfile(currentUser);

    setProfileData(nextProfile);

    if (!isEditing) {
      setTempData(nextProfile);
    }

  }, [currentUser, isEditing]);


  // Synchronize profile picture

  useEffect(() => {

    setAvatarUrl(
      currentUser?.avatarUrl ||
      getAvatar(employeeKey)
    );

    const unsubscribe =
      subscribeAvatarStore(() => {
        setAvatarUrl(getAvatar(employeeKey));
      });

    return unsubscribe;

  }, [employeeKey, currentUser?.avatarUrl]);


  const fullName = `
    ${profileData.firstName || ""}
    ${profileData.lastName || ""}
  `.trim().replace(/\s+/g, " ") ||
    currentUser?.name ||
    "HR User";

  const initials = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  const companyName =
    profileData.companyName ||
    (
      profileData.companyId
        ? getCompanyById(profileData.companyId)?.name
        : ""
    ) ||
    "Not assigned";

  const activeData =
    isEditing ? tempData : profileData;

  const statusText =
    profileData.employmentStatus || "Not available";

  const isActive =
    statusText.toLowerCase() === "active";


  // ==========================================================
  // EDIT PROFILE
  // ==========================================================

  const handleEdit = () => {

    setTempData({ ...profileData });
    setIsEditing(true);

  };

  const handleCancel = () => {

    setTempData({ ...profileData });
    setIsEditing(false);

  };

  const handleChange = (event) => {

    const { name, value } = event.target;

    setTempData((previous) => ({
      ...previous,
      [name]: value
    }));

  };


  const handleSave = (event) => {

    event?.preventDefault();

    if (!tempData.firstName.trim()) {
      onTriggerToast?.("First name is required.");
      return;
    }

    const updatedUser = {
      ...currentUser,

      name: `
        ${tempData.firstName}
        ${tempData.lastName || ""}
      `.trim().replace(/\s+/g, " "),

      firstName: tempData.firstName.trim(),
      lastName: tempData.lastName.trim(),

      dob: tempData.dob,
      gender: tempData.gender,
      personalEmail: tempData.personalEmail,

      mobile: tempData.mobile,
      altMobile: tempData.altMobile,

      address: tempData.address,
      city: tempData.city,
      state: tempData.state,
      country: tempData.country,
      pinCode: tempData.pinCode
    };

    try {

      const raw = localStorage.getItem(
        "hrms_registered_users"
      );

      if (raw && tempData.employeeId) {

        const users = JSON.parse(raw);

        if (Array.isArray(users)) {

          const updatedList = users.map((user) => {

            const userId =
              user.employeeId ||
              user.employee_id ||
              "";

            const matches =
              String(userId).toUpperCase() ===
              String(tempData.employeeId).toUpperCase();

            return matches
              ? { ...user, ...updatedUser }
              : user;
          });

          localStorage.setItem(
            "hrms_registered_users",
            JSON.stringify(updatedList)
          );
        }
      }

    } catch (error) {

      console.error(
        "Unable to update local profile:",
        error
      );

    }

    onUpdateUser?.(updatedUser);

    try {

      const changes = diffObjects(
        profileData,
        tempData
      );

      logEvent({
        action: "edit_profile",
        category: "Data changes",
        module: "Profile",
        description: "Updated personal employee profile details",

        target: {
          type: "Profile",
          id: profileData.employeeId,
          name: fullName
        },

        metadata: {
          diff: changes
        },

        user: currentUser,
        status: "Success"
      });

    } catch (error) {

      console.error(
        "Profile audit logging failed:",
        error
      );

    }

    setProfileData({ ...tempData });
    setIsEditing(false);

    onTriggerToast?.(
      "Profile details updated successfully!"
    );

  };


  const fieldProps = {
    editing: isEditing,
    onChange: handleChange
  };


  // ==========================================================
  // PAGE RENDER
  // ==========================================================

  return (
    <div className="
      w-full min-w-0
      flex flex-col gap-6
      text-ink
    ">

      {/* PROFILE OVERVIEW CARD */}

      <section className="
        w-full rounded-2xl
        border border-line
        bg-surface shadow-sm
        p-5 md:p-6
      ">

        <div className="
          flex flex-col lg:flex-row
          lg:items-center
          justify-between gap-5
        ">

          <div className="
            flex flex-col sm:flex-row
            sm:items-center gap-5
          ">

            <button
              type="button"
              onClick={() =>
                setIsPhotoModalOpen(true)
              }
              title="Change profile photo"
              aria-label="Change profile photo"
              className="
                relative w-24 h-24
                rounded-full shrink-0
                bg-accent text-on-accent
                flex items-center justify-center
                border-4 border-surface2
                shadow-md cursor-pointer
              "
            >

              {avatarUrl ? (

                <img
                  src={avatarUrl}
                  alt={fullName}
                  className="
                    w-full h-full
                    rounded-full object-cover
                  "
                />

              ) : (

                <span className="
                  font-display
                  text-3xl font-bold
                ">
                  {initials}
                </span>

              )}

              <span className="
                absolute -bottom-1 -right-1
                w-8 h-8 rounded-full
                bg-surface text-accent
                border border-line
                flex items-center justify-center
              ">
                <Icon
                  name="camera"
                  className="w-4 h-4"
                />
              </span>

            </button>

            <div className="min-w-0">

              <div className="
                flex flex-wrap items-center gap-3
              ">

                <h2 className="
                  font-display text-2xl
                  md:text-3xl font-bold
                  text-ink break-words
                ">
                  {fullName}
                </h2>

                <span className={`
                  px-3 py-1 rounded-full
                  text-xs font-semibold border
                  ${
                    isActive
                      ? "bg-accent/10 text-accent border-accent/30"
                      : "bg-surface2 text-muted border-line"
                  }
                `}>
                  {statusText}
                </span>

              </div>

              <p className="
                text-sm text-muted mt-2
              ">
                {profileData.role || "HR"}
                {" • "}
                {profileData.dept || "Not assigned"}
              </p>

              <div className="
                flex flex-wrap items-center
                gap-2 mt-4
              ">

                {[
                  profileData.systemRole || "HR",
                  profileData.employeeId,
                  companyName
                ].filter(Boolean).map((item, index) => (

                  <span
                    key={`${index}-${item}`}
                    className="
                      px-3 py-1.5 rounded-lg
                      bg-surface2 border border-line
                      text-xs text-ink font-medium
                    "
                  >
                    {item}
                  </span>

                ))}

              </div>

            </div>

          </div>


          {/* PROFILE ACTIONS */}

          <div className="
            flex flex-wrap items-center gap-2
          ">

            {!isEditing ? (

              <PrimaryButton
                icon="edit-3"
                onClick={handleEdit}
              >
                Edit Profile
              </PrimaryButton>

            ) : (

              <>

                <SecondaryButton
                  onClick={handleCancel}
                >
                  Cancel
                </SecondaryButton>

                <PrimaryButton
                  icon="check"
                  onClick={handleSave}
                >
                  Save Changes
                </PrimaryButton>

              </>

            )}

          </div>

        </div>

      </section>


      {/* EMPLOYMENT SUMMARY */}

      <div className="
        grid grid-cols-1 sm:grid-cols-2
        xl:grid-cols-4 gap-4
      ">

        {[
          {
            label: "Employee ID",
            value: profileData.employeeId,
            icon: "user"
          },
          {
            label: "Department",
            value: profileData.dept,
            icon: "briefcase"
          },
          {
            label: "Work Location",
            value: profileData.workLocation,
            icon: "map-pin"
          },
          {
            label: "Joining Date",
            value: profileData.joiningDate,
            icon: "calendar"
          }
        ].map((item) => (

          <div
            key={item.label}
            className="
              bg-surface border border-line
              rounded-2xl p-4 shadow-sm
            "
          >

            <div className="
              flex items-center justify-between
              gap-2
            ">

              <span className="
                text-xs text-muted font-semibold
              ">
                {item.label}
              </span>

              <Icon
                name={item.icon}
                className="w-4 h-4 text-accent"
              />

            </div>

            <p className="
              text-base font-bold
              text-ink mt-3 break-words
            ">
              {item.value || "Not assigned"}
            </p>

          </div>

        ))}

      </div>


      {/* PERSONAL INFORMATION */}

      <ProfileSection
        title="Personal Information"
        description="Manage your personal profile details."
        icon="user"
      >

        <ProfileField
          label="First Name"
          name="firstName"
          value={activeData.firstName}
          editable
          {...fieldProps}
        />

        <ProfileField
          label="Last Name"
          name="lastName"
          value={activeData.lastName}
          editable
          {...fieldProps}
        />

        <ProfileField
          label="Full Name"
          name="fullName"
          value={
            `${activeData.firstName} ${activeData.lastName}`.trim()
          }
          fullWidth
        />

        <ProfileField
          label="Date of Birth"
          name="dob"
          type="date"
          value={activeData.dob}
          editable
          {...fieldProps}
        />

        <ProfileField
          label="Gender"
          name="gender"
          value={activeData.gender}
          editable
          {...fieldProps}
        />

      </ProfileSection>


      {/* CONTACT INFORMATION */}

      <ProfileSection
        title="Contact Information"
        description="Your official and personal contact details."
        icon="mail"
      >

        <ProfileField
          label="Official Email"
          name="officialEmail"
          value={activeData.officialEmail}
        />

        <ProfileField
          label="Personal Email"
          name="personalEmail"
          type="email"
          value={activeData.personalEmail}
          editable
          {...fieldProps}
        />

        <ProfileField
          label="Mobile Number"
          name="mobile"
          type="tel"
          value={activeData.mobile}
          editable
          {...fieldProps}
        />

        <ProfileField
          label="Alternate Mobile Number"
          name="altMobile"
          type="tel"
          value={activeData.altMobile}
          editable
          {...fieldProps}
        />

      </ProfileSection>


      {/* EMPLOYMENT INFORMATION */}

      <ProfileSection
        title="Employment Details"
        description="Organization and employment information."
        icon="briefcase"
      >

        <ProfileField
          label="Employee ID"
          name="employeeId"
          value={profileData.employeeId}
        />

        <ProfileField
          label="Company"
          name="companyName"
          value={companyName}
        />

        <ProfileField
          label="Department"
          name="dept"
          value={profileData.dept}
        />

        <ProfileField
          label="Designation"
          name="role"
          value={profileData.role}
        />

        <ProfileField
          label="System Role"
          name="systemRole"
          value={profileData.systemRole}
        />

        <ProfileField
          label="Reporting Manager"
          name="reportingManager"
          value={profileData.reportingManager}
        />

        <ProfileField
          label="Joining Date"
          name="joiningDate"
          value={profileData.joiningDate}
        />

        <ProfileField
          label="Employment Type"
          name="employmentType"
          value={profileData.employmentType}
        />

        <ProfileField
          label="Work Location"
          name="workLocation"
          value={profileData.workLocation}
        />

        <ProfileField
          label="Employment Status"
          name="employmentStatus"
          value={profileData.employmentStatus}
        />

      </ProfileSection>


      {/* ADDRESS INFORMATION */}

      <ProfileSection
        title="Residential Address"
        description="Manage your current residential address."
        icon="map-pin"
      >

        <ProfileField
          label="Address"
          name="address"
          value={activeData.address}
          editable
          multiline
          fullWidth
          {...fieldProps}
        />

        <ProfileField
          label="City"
          name="city"
          value={activeData.city}
          editable
          {...fieldProps}
        />

        <ProfileField
          label="State"
          name="state"
          value={activeData.state}
          editable
          {...fieldProps}
        />

        <ProfileField
          label="Country"
          name="country"
          value={activeData.country}
          editable
          {...fieldProps}
        />

        <ProfileField
          label="PIN Code"
          name="pinCode"
          value={activeData.pinCode}
          editable
          {...fieldProps}
        />

      </ProfileSection>


      {/* QUICK ACCESS */}

      <section className="
        rounded-2xl bg-surface
        border border-line p-5
      ">

        <h2 className="
          font-display font-bold
          text-base text-ink
        ">
          Quick Access
        </h2>

        <p className="
          text-xs text-muted mt-1 mb-4
        ">
          Access your account services.
        </p>

        <div className="
          grid grid-cols-1 sm:grid-cols-2
          xl:grid-cols-4 gap-3
        ">

          {[
            {
              title: "My Payslips",
              icon: "briefcase",
              route: "payroll"
            },
            {
              title: "Account Settings",
              icon: "settings",
              route: "account-settings"
            },
            {
              title: "Notifications",
              icon: "bell",
              route: "notifications"
            },
            {
              title: "Attendance",
              icon: "clock",
              route: "attendance"
            }
          ].map((item) => (

            <button
              key={item.route}
              type="button"
              onClick={() =>
                onNavigate?.(item.route)
              }
              className="
                flex items-center gap-3
                p-4 rounded-xl
                bg-surface2 border border-line
                hover:border-accent
                text-ink text-left
                transition cursor-pointer
              "
            >

              <Icon
                name={item.icon}
                className="w-5 h-5 text-accent"
              />

              <span className="
                flex-1 text-sm font-semibold
              ">
                {item.title}
              </span>

              <Icon
                name="chevron-right"
                className="w-4 h-4 text-muted"
              />

            </button>

          ))}

        </div>

      </section>


      {/* PROFILE PICTURE MODAL */}

      <ProfilePictureModal
        isOpen={isPhotoModalOpen}
        onClose={() =>
          setIsPhotoModalOpen(false)
        }
        employee={currentUser}
        currentAvatarUrl={avatarUrl}
        onTriggerToast={onTriggerToast}
        onAvatarSaved={(newUrl) => {

          setAvatarUrl(newUrl);

          onUpdateUser?.({
            ...currentUser,
            avatarUrl: newUrl
          });

        }}
      />

    </div>
  );
};

export default MyProfileView;
