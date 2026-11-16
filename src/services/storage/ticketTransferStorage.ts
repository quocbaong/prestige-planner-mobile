/**
 * Ticket Transfer & Companion Assignment Storage
 * Persists ticket companion assignments in AsyncStorage.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getActiveAccountId } from './cacheStorage';

export interface TicketCompanionAssignment {
  ticketCode: string;
  companionEmail: string;
  companionName?: string;
  assignedAt: string;
}

const TRANSFER_PREFIX = 'prestige_ticket_transfers_v1_';

function getStorageKey(accountId: string): string {
  return `${TRANSFER_PREFIX}${accountId}`;
}

export const ticketTransferStorage = {
  /**
   * Retrieves all transferred tickets for the given or active account.
   */
  async getAssignments(accountId?: string): Promise<TicketCompanionAssignment[]> {
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';
    try {
      const raw = await AsyncStorage.getItem(getStorageKey(accId));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  /**
   * Checks if a ticket is currently assigned to a companion.
   */
  async getAssignment(
    ticketCode: string,
    accountId?: string
  ): Promise<TicketCompanionAssignment | null> {
    if (!ticketCode) return null;
    const list = await this.getAssignments(accountId);
    return list.find((item) => item.ticketCode === ticketCode) || null;
  },

  /**
   * Assigns a ticket to a companion.
   */
  async assignTicket(
    assignment: TicketCompanionAssignment,
    accountId?: string
  ): Promise<TicketCompanionAssignment[]> {
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';
    const current = await this.getAssignments(accId);
    const filtered = current.filter((item) => item.ticketCode !== assignment.ticketCode);
    const updated = [assignment, ...filtered];
    try {
      await AsyncStorage.setItem(getStorageKey(accId), JSON.stringify(updated));
    } catch {
      // ignore
    }
    return updated;
  },

  /**
   * Revokes companion assignment, returning ticket to buyer.
   */
  async revokeAssignment(
    ticketCode: string,
    accountId?: string
  ): Promise<TicketCompanionAssignment[]> {
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';
    const current = await this.getAssignments(accId);
    const updated = current.filter((item) => item.ticketCode !== ticketCode);
    try {
      await AsyncStorage.setItem(getStorageKey(accId), JSON.stringify(updated));
    } catch {
      // ignore
    }
    return updated;
  },
};

