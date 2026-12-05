// src/services/supportService.js
// Mock only. Replace with real API; enforce scope and rules on the server.

import { apiClient, getStoredToken } from '../../../api/index.js';
import { INITIAL_TICKETS } from '../data/employee.js';
import { authService } from './authService.js';

const STORAGE_TICKETS_KEY = 'hrms_emp_support_tickets';

function hasBackendSession() {
  const token = getStoredToken();
  return Boolean(token && !token.startsWith('hrms-test-only:'));
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_TICKETS_KEY);
    return raw ? JSON.parse(raw) : INITIAL_TICKETS;
  } catch {
    return INITIAL_TICKETS;
  }
}

function save(tickets) {
  localStorage.setItem(STORAGE_TICKETS_KEY, JSON.stringify(tickets));
}

export const supportService = {
  async getTickets() {
    if (hasBackendSession()) {
      try {
        const res = await apiClient.get('/v1/support/tickets');
        const rows = Array.isArray(res?.data) ? res.data : [];
        if (rows.length) {
          save(rows);
          return rows;
        }
      } catch (err) {
        console.warn('Failed to fetch support tickets from backend:', err);
      }
    }
    await new Promise(r => setTimeout(r, 200));
    return load();
  },

  async createTicket(data) {
    if (hasBackendSession()) {
      const res = await apiClient.post('/v1/support/tickets', {
        category: data.category,
        subject: data.subject,
        description: data.description,
        priority: data.priority || 'Normal'
      });
      if (res?.data) {
        const tickets = load();
        const updated = [res.data, ...tickets.filter(t => t.id !== res.data.id)];
        save(updated);
        return res.data;
      }
    }
    await new Promise(r => setTimeout(r, 400));
    const tickets = load();
    const newId = `HRQ-2026-${String(tickets.length + 143).padStart(4, '0')}`;

    const newTicket = {
      id: newId,
      category: data.category,
      subject: data.subject,
      description: data.description,
      priority: data.priority || 'Normal',
      status: 'Open',
      created: new Date().toISOString().slice(0, 10),
      lastUpdate: 'Just now',
      assignedTo: 'HR Triage Queue',
      slaResponse: 'Response due in 4h',
      attachment: data.attachment ? data.attachment.name : null,
      messages: [
        {
          id: 'm-' + Date.now(),
          sender: authService.getStoredProfile().name,
          role: 'Employee',
          time: 'Just now',
          text: data.description
        }
      ]
    };

    const updated = [newTicket, ...tickets];
    save(updated);
    return newTicket;
  },

  async addReply(ticketId, messageText) {
    if (hasBackendSession() && String(ticketId).startsWith('TKT_')) {
      const res = await apiClient.patch(`/v1/support/tickets/${encodeURIComponent(ticketId)}`, {
        replyText: messageText
      });
      if (res?.data) {
        const tickets = load().map(t => (t.id === ticketId ? res.data : t));
        save(tickets);
        return res.data.messages?.[res.data.messages.length - 1] || { id: 'm-' + Date.now(), text: messageText };
      }
    }
    await new Promise(r => setTimeout(r, 300));
    const tickets = load();
    const newMsg = {
      id: 'm-' + Date.now(),
      sender: authService.getStoredProfile().name,
      role: 'Employee',
      time: 'Just now',
      text: messageText
    };

    const updated = tickets.map(t => {
      if (t.id === ticketId) {
        return {
          ...t,
          lastUpdate: 'Just now',
          messages: [...(t.messages || []), newMsg]
        };
      }
      return t;
    });

    save(updated);
    return newMsg;
  },

  async updateTicketStatus(ticketId, newStatus) {
    if (hasBackendSession() && String(ticketId).startsWith('TKT_')) {
      await apiClient.patch(`/v1/support/tickets/${encodeURIComponent(ticketId)}`, { status: newStatus }).catch(() => {});
    }
    await new Promise(r => setTimeout(r, 300));
    const tickets = load();
    const updated = tickets.map(t => t.id === ticketId ? { ...t, status: newStatus, lastUpdate: 'Just now' } : t);
    save(updated);
    return true;
  },

  async rateTicket(ticketId, rating) {
    if (hasBackendSession() && String(ticketId).startsWith('TKT_')) {
      await apiClient.patch(`/v1/support/tickets/${encodeURIComponent(ticketId)}`, { rating }).catch(() => {});
    }
    await new Promise(r => setTimeout(r, 250));
    const tickets = load();
    const updated = tickets.map(t => t.id === ticketId ? { ...t, rating } : t);
    save(updated);
    return true;
  },

  async deleteTicket(ticketId) {
    if (hasBackendSession() && String(ticketId).startsWith('TKT_')) {
      await apiClient.delete(`/v1/support/tickets/${encodeURIComponent(ticketId)}`).catch(() => {});
    }
    await new Promise(r => setTimeout(r, 250));
    const tickets = load();
    const updated = tickets.filter(t => t.id !== ticketId);
    save(updated);
    return true;
  }
};

export default supportService;

