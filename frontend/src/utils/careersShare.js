/**
 * Shared Careers & LinkedIn job posting helpers for Technomold public Careers
 * and HR Recruitment dashboards.
 */

export function buildCareersPortalUrl(jobId = '') {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://technomold.in';
  if (!jobId) return `${origin}/careers`;
  return `${origin}/careers?jobId=${encodeURIComponent(String(jobId))}`;
}

export function buildLinkedInJobPostText(job = null) {
  const portalUrl = buildCareersPortalUrl(job?.id || '');
  if (!job) {
    return [
      'Technomold IT Solutions is hiring across multiple teams!',
      '',
      'Explore open roles and apply directly through our Careers Portal:',
      portalUrl,
      '',
      '#Technomold #Hiring #Careers #TechJobs',
    ].join('\n');
  }

  const dept = job.department || job.dept || 'Engineering';
  const employmentType = job.employmentType || job.type || 'Full-Time';
  const workMode = job.workMode || 'On-site';
  const location = job.location || 'Hyderabad';
  const lines = [
    `We're hiring: ${job.title} at Technomold IT Solutions!`,
    '',
    `Department: ${dept} (${employmentType} · ${workMode})`,
    `Location: ${location}`,
    job.experience ? `Experience: ${job.experience}` : '',
    job.salaryRange ? `Compensation: ${job.salaryRange}` : '',
    job.openings ? `Openings: ${job.openings}` : '',
    job.applicationDeadline ? `Apply before: ${job.applicationDeadline}` : '',
  ].filter(Boolean);

  if (job.description) {
    const snippet = String(job.description).trim().slice(0, 180);
    lines.push('', `Role Overview: ${snippet}${job.description.length > 180 ? '...' : ''}`);
  }

  lines.push(
    '',
    `Apply directly here: ${portalUrl}`,
    '',
    '#Technomold #Hiring #Careers #JobOpening'
  );
  return lines.join('\n');
}

export async function shareCareerLink({ job = null, title, text } = {}) {
  const url = buildCareersPortalUrl(job?.id || '');
  const shareTitle = title || (job ? `${job.title} — Technomold Careers` : 'Technomold Careers');
  const shareText =
    text ||
    (job
      ? `Check out this ${job.title} opening at Technomold IT Solutions:`
      : 'Explore open positions at Technomold IT Solutions:');

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: shareTitle, text: shareText, url });
      return { mode: 'native', url };
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { mode: 'cancelled', url };
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url);
    return { mode: 'clipboard', url };
  }

  return { mode: 'url', url };
}

export async function openLinkedInJobShare(job = null) {
  const postText = buildLinkedInJobPostText(job);
  const url = buildCareersPortalUrl(job?.id || '');

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(postText);
    } catch {
      // Clipboard write is best-effort alongside opening LinkedIn composer.
    }
  }

  const linkedInUrl = `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(postText)}`;
  if (typeof window !== 'undefined') {
    window.open(linkedInUrl, '_blank', 'noopener,noreferrer');
  }
  return { linkedInUrl, postText, url };
}
