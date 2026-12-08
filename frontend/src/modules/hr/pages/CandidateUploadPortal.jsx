import React, { useState } from 'react';

export function CandidateUploadPortal() {
  const [formData, setFormData] = useState({
    name: 'Vinay Rayapudi',
    email: 'vinay@technomold.in',
    candidateId: 'CAND-101',
    role: 'Associate Software Engineer',
    department: 'Engineering',
    salary: '4,50,000'
  });

  const [files, setFiles] = useState({
    govt_id: '',
    pan_card: '',
    education: '',
    bank_proof: ''
  });

  const [submitted, setSubmitted] = useState(false);

  const handleFileChange = (key, e) => {
    if (e.target.files && e.target.files[0]) {
      setFiles(prev => ({ ...prev, [key]: e.target.files[0].name }));
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    // Create onboarding record for HR dashboard sync
    const newOnboardingCandidate = {
      id: formData.candidateId,
      employeeId: `EMP-${Date.now().toString().slice(-4)}`,
      name: formData.name,
      email: formData.email,
      role: formData.role,
      dept: formData.department,
      annualCTC: formData.salary,
      joiningDate: '2026-09-04',
      isOfferAccepted: true,
      documents: [
        { key: 'govt_id', label: 'Aadhaar / Government ID', status: 'Pending', fileName: files.govt_id || 'dummy_aadhaar.pdf' },
        { key: 'pan_card', label: 'PAN Card', status: 'Pending', fileName: files.pan_card || 'dummy_pan.pdf' },
        { key: 'education', label: 'Educational Certificates', status: 'Pending', fileName: files.education || 'dummy_degree.pdf' },
        { key: 'bank_proof', label: 'Bank Account & Cancelled Cheque', status: 'Pending', fileName: files.bank_proof || 'dummy_bank.pdf' }
      ],
      isAllApproved: false,
      isAppointmentReleased: false
    };

    // Save to localStorage so it instantly appears in HR Onboarding Dashboard
    const existing = JSON.parse(localStorage.getItem('hrms_registered_users') || '[]');
    const filtered = existing.filter(item => item.email !== formData.email);
    localStorage.setItem('hrms_registered_users', JSON.stringify([newOnboardingCandidate, ...filtered]));
    window.dispatchEvent(new Event('hrms-users-updated'));

    setSubmitted(true);
  };

  if (submitted) {
    return (
      <div style={{ maxWidth: '600px', margin: '60px auto', padding: '40px', textAlign: 'center', background: '#fff', borderRadius: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.1)', fontFamily: 'Arial' }}>
        <h2 style={{ color: '#16a34a', marginBottom: '10px' }}>Documents Submitted Successfully!</h2>
        <p style={{ color: '#4b5563', fontSize: '14px' }}>Your documents have been submitted successfully. HR will verify them and release your appointment letter shortly.</p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '650px', margin: '40px auto', padding: '30px', fontFamily: 'Arial, sans-serif', background: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
      <h2 style={{ color: '#1e3a8a', marginTop: 0, fontSize: '20px' }}>TechnoMold IT Solutions - Candidate Portal</h2>
      <p style={{ fontSize: '13px', color: '#64748b' }}>Please upload your mandatory verification documents below.</p>
      
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '20px' }}>
        <div>
          <label style={{ display: 'block', fontWeight: 'bold', fontSize: '12px', marginBottom: '4px' }}>Full Name</label>
          <input type="text" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }} required />
        </div>

        <div>
          <label style={{ display: 'block', fontWeight: 'bold', fontSize: '12px', marginBottom: '4px' }}>Email ID</label>
          <input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }} required />
        </div>

        <hr style={{ border: '0', borderTop: '1px solid #cbd5e1', margin: '5px 0' }} />

        <div>
          <label style={{ display: 'block', fontWeight: 'bold', fontSize: '12px', marginBottom: '4px' }}>1. Aadhaar / Government ID</label>
          <input type="file" onChange={e => handleFileChange('govt_id', e)} style={{ fontSize: '12px' }} />
        </div>

        <div>
          <label style={{ display: 'block', fontWeight: 'bold', fontSize: '12px', marginBottom: '4px' }}>2. PAN Card</label>
          <input type="file" onChange={e => handleFileChange('pan_card', e)} style={{ fontSize: '12px' }} />
        </div>

        <div>
          <label style={{ display: 'block', fontWeight: 'bold', fontSize: '12px', marginBottom: '4px' }}>3. Educational Certificates</label>
          <input type="file" onChange={e => handleFileChange('education', e)} style={{ fontSize: '12px' }} />
        </div>

        <div>
          <label style={{ display: 'block', fontWeight: 'bold', fontSize: '12px', marginBottom: '4px' }}>4. Bank Account Proof</label>
          <input type="file" onChange={e => handleFileChange('bank_proof', e)} style={{ fontSize: '12px' }} />
        </div>

        <button type="submit" style={{ padding: '10px 20px', background: '#2563eb', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer', marginTop: '10px' }}>
          Submit Documents
        </button>
      </form>
    </div>
  );
}