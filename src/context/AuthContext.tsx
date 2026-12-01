import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { AppState, AppStateStatus, Alert } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';
import { 
  UserRole, User, CollectionRecord, PigmiAccount, AgentSummary,
  DashboardSummary, RemittanceStatus, PassbookStatement, CollectionReport, CommissionReport,
  PassbookTransaction, CollectionReportItem, PigmyScheme, DropdownOptions, AgentCustomerRequest,
  AgentCustomer, ProductType, CustomerDoorstepProfile,
  ManagerBranchId, ManagerCommandPayload, ManagerApprovalItem, ManagerApprovalStatus,
  ManagerAgentControlItem, ManagerEodChecklistItem,
  CustomerFullPortalPayload, CustomerServiceRequest, CustomerServiceRequestType,
  CustomerLoanEmiItem, CustomerRecentActivityItem, AgentPickupRequest, LoanApplicationData
} from '../types';
import {
  apiClient,
  CONFIG,
  CURRENT_SANSTHA,
  IS_SALES_DEMO_BUILD,
  IS_LIVE_ONLY_BUILD,
  SANSTHA_REGISTRY,
  SansthaKey,
  getDefaultSansthaName,
  setRuntimeSanstha,
  setRuntimeSansthaName,
  setInMemoryAuthToken,
  registerUnauthorizedHandler,
} from '../config';
import { calculateLoanPaymentSplit, inferLoanCalculationMethod } from '../utils/loanCalculator';
import { parseStructuredSubtitle } from '../utils/statementPdf';
import {
  DEMO_USERS,
  DEMO_AGENTS,
  DEMO_PIGMI_ACCOUNTS,
  DEMO_AGENT_CUSTOMERS,
  DEMO_DOORSTEP_PROFILES,
  DEMO_CUSTOMER_PORTAL_DATA,
  DEMO_CUSTOMER_PASSBOOKS,
  DEMO_SCHEMES,
  DEMO_BRANCHES,
  DEMO_BRANCH_SEEDS,
  DEMO_MANAGER_APPROVALS,
  DEMO_MANAGER_AGENTS,
  DEMO_OVERDUE_LOANS,
  DEMO_MATURITY_ITEMS,
  DEMO_CUSTOMER_SHARE_ACCOUNT,
  DEMO_CUSTOMER_DUE_REMINDERS,
  DEMO_CUSTOMER_LOAN_SCHEDULE,
  DEMO_CUSTOMER_INTEREST_RATES,
  DEMO_CUSTOMER_PROFILE,
  DEMO_CUSTOMER_SERVICE_REQUESTS,
  buildInitialDemoCollections,
  DemoCustomerPassbook,
} from '../data/mockData';

const EMPTY_USER: User = {
  id: '',
  name: '',
  email: '',
  phone: '',
  role: 'AGENT',
};

interface AuthContextType {
  isAuthenticated: boolean;
  isDemoMode: boolean;
  sansthaName: string;
  selectedSanstha: SansthaKey;
  selectSanstha: (key: SansthaKey) => Promise<void>;
  setDemoSansthaName: (name: string) => Promise<void>;
  resetDemoData: () => void;
  currentRole: UserRole;
  currentUser: User;
  login: (username?: string, password?: string, role?: UserRole, credential?: any) => Promise<void>;
  loginDemo: (role: UserRole, customIdentifier?: string) => Promise<void>;
  switchDemoRole: (role: UserRole) => void;
  logout: () => Promise<void>;
  accounts: PigmiAccount[];
  collections: CollectionRecord[];
  agents: AgentSummary[];
  agentCustomers: AgentCustomer[];
  managerApprovals: ManagerApprovalItem[];
  managerAgents: ManagerAgentControlItem[];
  customerServiceRequests: CustomerServiceRequest[];
  agentPickupRequests: AgentPickupRequest[];
  fetchAgentPickupRequests: (agentIdInput?: string | number) => Promise<AgentPickupRequest[]>;
  updatePickupRequestStatus: (
    requestId: string,
    status: 'COMPLETED' | 'REJECTED',
    remarks?: string
  ) => Promise<void>;
  fetchManagerCommandData: (branchId?: ManagerBranchId) => Promise<ManagerCommandPayload>;
  updateManagerApproval: (id: string, status: ManagerApprovalStatus, remarks?: string) => Promise<void>;
  toggleManagerAgentLock: (agentId: string) => Promise<void>;
  acceptManagerAgentRemittance: (agentId: string, amount: number) => Promise<void>;
  fetchCustomerFullPortal: () => Promise<CustomerFullPortalPayload>;
  submitCustomerServiceRequest: (req: {
    type: CustomerServiceRequestType;
    title: string;
    subtitle: string;
    amount?: number;
    preferredSlot?: string;
    details?: { label: string; value: string }[];
    loanApplication?: LoanApplicationData;
  }) => Promise<CustomerServiceRequest>;
  fetchCustomerLoanSchedule: (loanAccountId: number) => Promise<CustomerLoanEmiItem[]>;
  changeCustomerMpin: (oldPin: string, newPin: string) => Promise<{ success: boolean; message: string }>;
  fetchAgentProfile: (agentId: string | number) => Promise<any>;
  fetchAgentAccounts: (agentId: string | number) => Promise<PigmiAccount[]>;
  fetchAgentCustomers: (agentId: string | number) => Promise<AgentCustomer[]>;
  addCollectionRecord: (
    accountId: string,
    amount: number,
    paymentMode: 'CASH' | 'UPI' | 'BANK_TRANSFER',
    notes?: string
  ) => Promise<CollectionRecord>;
  lastCreatedReceipt: CollectionRecord | null;
  clearLastReceipt: () => void;

  // Agent & Report Endpoints
  getDashboardSummary: () => DashboardSummary;
  fetchDashboardSummary: (agentIdInput?: string | number) => Promise<DashboardSummary>;
  checkLockStatus: () => RemittanceStatus;
  createCustomer: (data: Partial<AgentCustomerRequest>) => Promise<any>;
  fetchPigmySchemes: () => Promise<PigmyScheme[]>;
  fetchDropdowns: () => Promise<DropdownOptions>;
  bulkSyncCollections: (items?: any[]) => Promise<any>;
  retryFailedCollection: (recordId: string) => Promise<any>;
  discardFailedCollection: (recordId: string) => Promise<void>;
  getPassbookStatement: (accountId: string, fromDate?: string, toDate?: string) => PassbookStatement;
  fetchPassbookStatement: (accountId: string, fromDate?: string, toDate?: string) => Promise<PassbookStatement>;
  getCollectionReport: (fromDate: string, toDate: string) => CollectionReport;
  fetchCollectionReport: (fromDate?: string, toDate?: string) => Promise<CollectionReport>;
  getCommissionReport: (fromDate: string, toDate: string) => CommissionReport;
  fetchCommissionReport: (fromDate?: string, toDate?: string) => Promise<CommissionReport>;
  fetchPigmyBookReport: (filter: 'TODAY' | 'LAST_7_DAYS' | 'THIS_MONTH' | 'LAST_MONTH') => Promise<{
    totalCollection: number;
    dailyRecords: { date: string; customers: number; amount: number }[];
  }>;
  fetchAdminSummary: () => Promise<{
    totalBalance: number;
    todaysCollection: number;
    todaysReceiptsCount: number;
    activeAccountsCount: number;
    activeAgentsCount: number;
  } | null>;
  activateCustomerTempPin: (mobileNo: string, cifNo: string, newPin: string) => Promise<void>;
  fetchCustomerPortalOverview: () => Promise<{
    summary: {
      customerId: number;
      cifNo: string;
      customerName: string;
      mobileNo: string;
      branchName: string;
      totalSavingsAndDeposits: number;
      totalLoanOutstanding: number;
      counts: { pigmy: number; saving: number; rd: number; fd: number; loan: number };
    };
    accounts: {
      pigmyAccounts: any[];
      savingAccounts: any[];
      rdAccounts: any[];
      fdAccounts: any[];
      loanAccounts: any[];
    };
  }>;
  fetchCustomerAccountPassbook: (productType: string, accountId: number) => Promise<{
    productType: string;
    accountNo: string;
    currentBalance: number;
    transactions: {
      id: number;
      date: string;
      type: string;
      crAmount: number;
      drAmount: number;
      balance: number;
      narration: string;
      reference: string;
    }[];
  }>;
  authToken: string;
  isLoadingAccounts: boolean;
  refreshAgentData: () => Promise<void>;
  fetchCustomerDoorstepProfile: (customerId: string | number, hintAccount?: PigmiAccount) => Promise<CustomerDoorstepProfile>;
  collectMultiProduct: (params: {
    productType: ProductType;
    accountId: number | string;
    accountNo: string;
    oldAccountNo?: string;
    customerName: string;
    customerPhone?: string;
    amount: number;
    paymentMode: 'CASH' | 'UPI' | 'BANK_TRANSFER';
    remarks?: string;
    latitude?: string;
    longitude?: string;
  }) => Promise<CollectionRecord>;
}

const deepClone = <T,>(obj: T): T => JSON.parse(JSON.stringify(obj));

const parsePositiveId = (value?: string | number | null): number | null => {
  if (value === undefined || value === null) return null;
  const parsed = parseInt(String(value).replace(/^[a-z_]+/i, ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const isTimestampToday = (ts?: string, iso?: string): boolean => {
  const now = new Date();
  const d = now.getDate();
  const m = now.getMonth() + 1;
  const y = now.getFullYear();
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  const isoToday = `${y}-${pad(m)}-${pad(d)}`;
  if (iso && String(iso).startsWith(isoToday)) return true;
  if (!ts) return false;
  return (
    ts.startsWith(now.toLocaleDateString()) ||
    ts.includes(`${d}/${m}/${y}`) ||
    ts.includes(`${pad(d)}/${pad(m)}/${y}`) ||
    ts.includes(isoToday)
  );
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(IS_SALES_DEMO_BUILD);
  const [selectedSanstha, setSelectedSansthaState] = useState<SansthaKey>(CURRENT_SANSTHA);
  const [sansthaName, setSansthaNameState] = useState<string>(CONFIG.SANSTHA_NAME);
  const [currentRole, setCurrentRole] = useState<UserRole>('AGENT');
  const [currentUser, setCurrentUser] = useState<User>(EMPTY_USER);
  const [accounts, setAccounts] = useState<PigmiAccount[]>([]);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [agentCustomers, setAgentCustomers] = useState<AgentCustomer[]>([]);
  const [lastCreatedReceipt, setLastCreatedReceipt] = useState<CollectionRecord | null>(null);
  const [authToken, setAuthToken] = useState<string>('');
  const [isLoadingAccounts, setIsLoadingAccounts] = useState<boolean>(false);
  const [serverLockStatus, setServerLockStatus] = useState<RemittanceStatus | null>(null);
  const [serverDashboardSummary, setServerDashboardSummary] = useState<DashboardSummary | null>(null);

  // Shared In-Memory Demo Store (synchronized across Agent, Manager & Customer demos)
  const demoInitializedRef = useRef(false);
  const [demoProfiles, setDemoProfiles] = useState<Record<string, CustomerDoorstepProfile>>(() =>
    deepClone(DEMO_DOORSTEP_PROFILES)
  );
  const [demoPortalAccounts, setDemoPortalAccounts] = useState(() =>
    deepClone(DEMO_CUSTOMER_PORTAL_DATA.accounts)
  );
  const [demoPassbooks, setDemoPassbooks] = useState<Record<string, DemoCustomerPassbook>>(() =>
    deepClone(DEMO_CUSTOMER_PASSBOOKS)
  );
  const [managerApprovals, setManagerApprovals] = useState<ManagerApprovalItem[]>(() =>
    deepClone(DEMO_MANAGER_APPROVALS)
  );
  const [managerAgents, setManagerAgents] = useState<ManagerAgentControlItem[]>(() =>
    deepClone(DEMO_MANAGER_AGENTS)
  );
  const [managerRemittedCashByBranch, setManagerRemittedCashByBranch] = useState<Record<number, number>>({});
  const buildInitialDemoPickups = (): AgentPickupRequest[] =>
    DEMO_CUSTOMER_SERVICE_REQUESTS.filter((r) => r.type === 'DOORSTEP_PICKUP').map((r) => ({
      id: `pck_${r.id}`,
      referenceNo: r.referenceNo,
      customerId: DEMO_CUSTOMER_PROFILE.customerId,
      customerName: DEMO_CUSTOMER_PROFILE.customerName,
      customerPhone: DEMO_CUSTOMER_PROFILE.mobileNo,
      customerAddress: DEMO_CUSTOMER_PROFILE.address,
      accountNo: DEMO_CUSTOMER_PORTAL_DATA.accounts.pigmyAccounts[0]?.accountNo || '',
      title: r.title,
      subtitle: r.subtitle,
      amount: r.amount,
      preferredSlot: r.preferredSlot,
      createdAt: r.createdAt,
      status: r.status,
      assignedAgentId: 'agt_2',
      assignedAgentName: DEMO_CUSTOMER_PROFILE.assignedAgentName,
      linkedCustomerRequestId: r.id,
    }));

  const [customerServiceRequests, setCustomerServiceRequests] = useState<CustomerServiceRequest[]>(() =>
    deepClone(DEMO_CUSTOMER_SERVICE_REQUESTS)
  );
  const [agentPickupRequests, setAgentPickupRequests] = useState<AgentPickupRequest[]>(() =>
    buildInitialDemoPickups()
  );

  const ensureDemoStoreInitialized = (forceReset = false) => {
    if (demoInitializedRef.current && !forceReset) return;
    demoInitializedRef.current = true;
    setAccounts(deepClone(DEMO_PIGMI_ACCOUNTS));
    setAgentCustomers(deepClone(DEMO_AGENT_CUSTOMERS));
    setAgents(deepClone(DEMO_AGENTS));
    setCollections(buildInitialDemoCollections());
    setDemoProfiles(deepClone(DEMO_DOORSTEP_PROFILES));
    setDemoPortalAccounts(deepClone(DEMO_CUSTOMER_PORTAL_DATA.accounts));
    setDemoPassbooks(deepClone(DEMO_CUSTOMER_PASSBOOKS));
    setManagerApprovals(deepClone(DEMO_MANAGER_APPROVALS));
    setManagerAgents(deepClone(DEMO_MANAGER_AGENTS));
    setManagerRemittedCashByBranch({});
    setCustomerServiceRequests(deepClone(DEMO_CUSTOMER_SERVICE_REQUESTS));
    setAgentPickupRequests(buildInitialDemoPickups());
    setServerLockStatus(null);
    setServerDashboardSummary(null);
  };

  const fetchLockStatus = async (agentIdInput?: string | number): Promise<RemittanceStatus | null> => {
    if (isDemoMode) {
      return {
        agentId: agentIdInput || currentUser.agentId || '2',
        collect_Pigmi: 1,
        is_pending: 0,
        status: 'ALLOWED',
        message: 'डेमो मोड सक्रिय — वसुलीसाठी एजंट अधिकृत आहे.',
        previousDaysCollectionDetails: [],
      };
    }
    const rawId = parsePositiveId(agentIdInput ?? currentUser.agentId ?? (await AsyncStorage.getItem('AGENT_ID')));
    if (!rawId) return null;
    try {
      const res = await apiClient.get(`/api/PigmyApp/CollectionStatus?agentId=` + rawId);
      if (res.data) {
        const data: RemittanceStatus = {
          agentId: res.data.agentId ?? rawId,
          collect_Pigmi: res.data.collect_Pigmi ?? (res.data.status === 'LOCKED' ? 0 : 1),
          is_pending: res.data.is_pending ?? (res.data.status === 'LOCKED' ? 1 : 0),
          status: res.data.status === 'LOCKED' ? 'LOCKED' : 'ALLOWED',
          message: res.data.message || (res.data.status === 'LOCKED' ? 'एजंट लॉक आहे. कृपया बँकेत रक्कम भरा.' : 'कमिशन व पिग्मी कलेक्शनसाठी एजंट अधिकृत आहे.'),
          previousDaysCollectionDetails: res.data.previousDaysCollectionDetails || []
        };
        setServerLockStatus(data);
        return data;
      }
    } catch (err: any) {
      console.warn('Failed to fetch remittance lock status from server:', err?.message);
    }
    return null;
  };

  const fetchAndReconcileTodaysCollections = async (agentIdInput: string | number): Promise<CollectionRecord[]> => {
    const rawAgentId = agentIdInput.toString().replace('agt_', '');
    
    // 1. Read phone memory (today's history, offline pending, and failed queue)
    let localHistory: CollectionRecord[] = [];
    let localPending: CollectionRecord[] = [];
    let localFailed: CollectionRecord[] = [];
    try {
      const historyRaw = await AsyncStorage.getItem('TODAYS_COLLECTIONS_HISTORY');
      const pendingRaw = await AsyncStorage.getItem('PENDING_COLLECTIONS');
      const failedRaw = await AsyncStorage.getItem('FAILED_COLLECTIONS');
      if (historyRaw) {
        const parsedHist: CollectionRecord[] = JSON.parse(historyRaw);
        localHistory = parsedHist.filter((h) => isTimestampToday(h.timestamp, h.collectionTimestamp));
      }
      if (pendingRaw) localPending = JSON.parse(pendingRaw);
      if (failedRaw) localFailed = JSON.parse(failedRaw);
    } catch (e) {
      console.warn('Error reading local collections from memory:', e);
    }

    const localMetaByKey = new Map<string, CollectionRecord>();
    for (const rec of [...localHistory, ...localPending]) {
      const k1 = (rec.receiptNo || '').trim().toUpperCase();
      const k2 = (rec.syncReferenceId || '').trim().toUpperCase();
      if (k1) localMetaByKey.set(k1, rec);
      if (k2) localMetaByKey.set(k2, rec);
    }

    // 2. Fetch today's collections from Server API
    let serverCollections: CollectionRecord[] = [];
    try {
      const res = await apiClient.get(`/api/PigmyApp/CollectionReport?agentId=${rawAgentId}`);
      const data = res.data;
      const list = data?.collections || (Array.isArray(data) ? data : []);
      if (Array.isArray(list)) {
        serverCollections = list.map((c: any) => {
          const recNo = c.receiptNo || c.ReceiptNo || `RC-SRV-${c.collectionId}`;
          const rawDate = c.collectionDate || c.CollectionDate || c.date || c.Date || new Date();
          const recDate = new Date(rawDate);
          const dateStr = !isNaN(recDate.getTime()) 
            ? `${recDate.toLocaleDateString()} ${recDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
            : new Date().toLocaleDateString();
          
          const rawAccId = String(c.pigmyAccountId || c.PigmyAccountId || c.accountId || '').replace('acc_', '');
          const targetAcc = accounts.find(a => 
            a.id.replace('acc_', '') === rawAccId || 
            (c.accountNo && a.accountNumber === c.accountNo) ||
            (c.accountNo && a.oldAccountNo === c.accountNo)
          );
          const effectiveAccId = targetAcc?.id || (rawAccId ? `acc_${rawAccId}` : '');
          const existingLocal = localMetaByKey.get(recNo.trim().toUpperCase());
          const rawProd = String(c.productType || c.ProductType || existingLocal?.productType || 'PIGMY').toUpperCase();
          const resolvedProd: ProductType =
            rawProd === 'LOAN' || rawProd === 'SAVING' || rawProd === 'RD' ? rawProd : 'PIGMY';
          const rawPay = String(c.paymentMode || c.PaymentMode || existingLocal?.paymentMode || 'CASH').toUpperCase();
          const resolvedPay: 'CASH' | 'UPI' | 'BANK_TRANSFER' =
            rawPay === 'UPI' ? 'UPI' : rawPay === 'BANK_TRANSFER' ? 'BANK_TRANSFER' : 'CASH';

          return {
            id: `srv_${c.collectionId || recNo}`,
            transactionId: `srv_txn_${c.collectionId || recNo}`,
            syncReferenceId: recNo,
            receiptNo: recNo,
            accountId: effectiveAccId,
            accountNumber: c.accountNo || c.AccountNo || targetAcc?.accountNumber || existingLocal?.accountNumber || '',
            oldAccountNo: targetAcc?.oldAccountNo || c.oldAccountNo || existingLocal?.oldAccountNo || '',
            customerName: c.customerName || c.CustomerName || c.memberName || targetAcc?.customerName || existingLocal?.customerName || '',
            customerPhone: targetAcc?.customerPhone || c.mobileNo || existingLocal?.customerPhone || '',
            agentId: `agt_${rawAgentId}`,
            agentName: currentUser.name || 'Agent',
            amount: Number(c.amount || c.CollectionAmount || 0),
            productType: resolvedProd,
            productTitle: existingLocal?.productTitle || (resolvedProd === 'LOAN' ? 'कर्ज हप्ता' : resolvedProd === 'SAVING' ? 'बचत ठेव' : resolvedProd === 'RD' ? 'आरडी हप्ता' : 'पिग्मी ठेव'),
            paymentMode: resolvedPay,
            timestamp: dateStr,
            collectionTimestamp: !isNaN(recDate.getTime()) ? recDate.toISOString() : undefined,
            status: 'VERIFIED' as const,
            syncStatus: 'SYNCED' as const,
            notes: existingLocal?.notes || 'सर्व्हरवरील अधिकृत संकलन'
          };
        });
      }
    } catch (serverErr: any) {
      console.warn('Could not fetch server collections, using local memory only:', serverErr?.message);
    }

    // 3. Compare & Reconcile:
    const serverReceiptKeys = new Set<string>();
    for (const sc of serverCollections) {
      if (sc.receiptNo) serverReceiptKeys.add(sc.receiptNo.trim().toUpperCase());
      if (sc.syncReferenceId) serverReceiptKeys.add(sc.syncReferenceId.trim().toUpperCase());
    }

    // Identify pending items that are already confirmed on server
    const remainingPending: CollectionRecord[] = [];
    for (const p of localPending) {
      const pKey1 = (p.receiptNo || '').trim().toUpperCase();
      const pKey2 = (p.syncReferenceId || '').trim().toUpperCase();
      if ((pKey1 && serverReceiptKeys.has(pKey1)) || (pKey2 && serverReceiptKeys.has(pKey2))) {
        // Already synced to server
      } else {
        remainingPending.push(p);
      }
    }
    if (remainingPending.length !== localPending.length) {
      await AsyncStorage.setItem('PENDING_COLLECTIONS', JSON.stringify(remainingPending)).catch(() => {});
    }

    // Merge: Server collections (guaranteed SYNCED) + Local Pending + Local Failed + Today's Local History
    const seenMap = new Map<string, CollectionRecord>();

    for (const sc of serverCollections) {
      const key = (sc.receiptNo || sc.syncReferenceId || sc.id).trim().toUpperCase();
      seenMap.set(key, sc);
    }

    for (const pc of remainingPending) {
      const key = (pc.receiptNo || pc.syncReferenceId || pc.id).trim().toUpperCase();
      if (!seenMap.has(key)) {
        seenMap.set(key, pc);
      }
    }

    for (const fc of localFailed) {
      const key = (fc.receiptNo || fc.syncReferenceId || fc.id).trim().toUpperCase();
      if (!seenMap.has(key)) {
        seenMap.set(key, { ...fc, syncStatus: 'SYNC_FAILED' });
      }
    }

    for (const hc of localHistory) {
      const key = (hc.receiptNo || hc.syncReferenceId || hc.id).trim().toUpperCase();
      if (!seenMap.has(key)) {
        seenMap.set(key, hc);
      }
    }

    const mergedCollections = Array.from(seenMap.values());

    setCollections(mergedCollections);
    const todaysOnly = mergedCollections.filter((c) => isTimestampToday(c.timestamp, c.collectionTimestamp));
    await AsyncStorage.setItem('TODAYS_COLLECTIONS_HISTORY', JSON.stringify(todaysOnly)).catch(() => {});

    return mergedCollections;
  };
  const fetchAgentPickupRequests = async (agentIdInput?: string | number): Promise<AgentPickupRequest[]> => {
    if (isDemoMode) {
      return agentPickupRequests;
    }
    const rawId = parsePositiveId(agentIdInput ?? currentUser.agentId ?? (await AsyncStorage.getItem('AGENT_ID')));
    if (!rawId) return [];
    try {
      const res = await apiClient.get('/api/PigmyApp/pickup-requests', {
        params: { agentId: rawId },
      });
      const list = Array.isArray(res.data) ? res.data : (res.data?.items || res.data?.data || []);
      const mapped: AgentPickupRequest[] = list.map((item: any, idx: number) => ({
        id: String(item.id ?? item.requestId ?? `live_pck_${idx}`),
        referenceNo: item.referenceNo || `REQ-${item.id ?? idx}`,
        customerId: item.customerId,
        customerName: item.customerName || item.memberName || 'खातेदार',
        customerPhone: item.customerPhone || item.mobileNo || '',
        customerAddress: item.customerAddress || item.address || '',
        accountNo: item.accountNo || '',
        title: item.title || 'एजंट घरी बोलवा',
        subtitle: item.subtitle || '',
        amount: item.amount !== undefined && item.amount !== null ? Number(item.amount) : undefined,
        preferredSlot: item.preferredSlot || '',
        createdAt: item.createdAt || '',
        status:
          item.status === 'COMPLETED' || item.status === 'REJECTED' || item.status === 'ASSIGNED'
            ? item.status
            : 'PENDING',
        assignedAgentId: item.assignedAgentId ?? `agt_${rawId}`,
        assignedAgentName: item.assignedAgentName || currentUser.name,
        linkedCustomerRequestId: item.id ? String(item.id) : undefined,
      }));
      setAgentPickupRequests(mapped);
      return mapped;
    } catch (err: any) {
      if (err?.response?.status !== 404) {
        console.warn('Failed to fetch agent pickup requests:', err?.message);
      }
      return [];
    }
  };

  const updatePickupRequestStatus = async (
    requestId: string,
    status: 'COMPLETED' | 'REJECTED',
    remarks?: string
  ) => {
    if (!isDemoMode) {
      const numericId = parsePositiveId(requestId);
      if (!numericId) {
        throw new Error('वैध पिकअप विनंती आयडी आढळला नाही.');
      }
      try {
        await apiClient.post(`/api/PigmyApp/pickup-requests/${numericId}/status`, {
          status,
          remarks: remarks || undefined,
        });
      } catch (err: any) {
        const msg = err?.response?.data?.message || err?.message || 'पिकअप विनंती अपडेट करताना त्रुटी आली.';
        throw new Error(msg);
      }
    }

    const target = agentPickupRequests.find((p) => p.id === requestId);
    setAgentPickupRequests((prev) =>
      prev.map((p) => (p.id === requestId ? { ...p, status } : p))
    );
    if (target?.linkedCustomerRequestId) {
      setCustomerServiceRequests((prev) =>
        prev.map((req) =>
          req.id === target.linkedCustomerRequestId ? { ...req, status } : req
        )
      );
    }
  };

  const refreshAgentData = async () => {
    if (isDemoMode) return;
    const resolvedAgentId = parsePositiveId(currentUser.agentId || (await AsyncStorage.getItem('AGENT_ID')));
    if (!resolvedAgentId) return;
    const rawAgentId = String(resolvedAgentId);
    setIsLoadingAccounts(true);
    try {
      await Promise.allSettled([
        fetchAgentAccounts(rawAgentId),
        fetchAgentCustomers(rawAgentId),
        fetchLockStatus(rawAgentId),
        fetchDashboardSummary(rawAgentId),
        fetchAndReconcileTodaysCollections(rawAgentId),
        fetchAgentPickupRequests(rawAgentId),
      ]);
    } catch (e) {
      console.error('Error refreshing agent data', e);
    } finally {
      setIsLoadingAccounts(false);
    }
  };

  const fetchAgentProfile = async (agentIdInput: string | number): Promise<any> => {
    const rawId = agentIdInput.toString().replace('agt_', '');
    try {
      const res = await apiClient.get(`/api/PigmyAgents/${rawId}`);
      return res.data;
    } catch (error) {
      console.error('Error fetching PigmyAgent profile:', error);
      return null;
    }
  };

  const fetchAgentAccounts = async (agentIdInput: string | number): Promise<PigmiAccount[]> => {
    const rawId = agentIdInput.toString().replace('agt_', '');
    setIsLoadingAccounts(true);
    try {
      let response;
      try {
        response = await apiClient.get(`/api/PigmyAccounts/Agent/${rawId}`);
      } catch (primaryErr: any) {
        console.warn('GET /api/PigmyAccounts/Agent failed, attempting fallback to /api/PigmyApp/customers:', primaryErr?.message);
        response = await apiClient.get(`/api/PigmyApp/customers?agentId=${rawId}`);
      }
      const data = response.data;
      const apiAccounts = Array.isArray(data) ? data : (data.value || data.data || []);
      if (Array.isArray(apiAccounts)) {
        const mappedAccounts: PigmiAccount[] = apiAccounts.map((acc: any) => {
          const directCustId = acc.customerId || acc.customerID || acc.memberId || acc.MemberId || acc.member?.id || acc.member?.memberId || acc.member?.customerId || acc.member?.CustomerID;
          const directCif = (acc.cifNo || acc.CifNo || acc.cif || acc.Cif || acc.member?.cifNo || acc.member?.CifNo || '').toString().trim();

          return {
            id: `acc_${acc.pigmyAccountId || acc.pigmyAccountID || acc.accountId || Math.random()}`,
            customerId: directCustId,
            accountNumber: acc.accountNo || `PGM-${acc.pigmyAccountId || acc.pigmyAccountID}`,
            cifNo: directCif,
          oldAccountNo: (
            acc.oldAccountNo ?? 
            acc.OldAccountNo ?? 
            acc.oldNo ?? 
            acc.OldNo ?? 
            acc.oldAccNo ?? 
            acc.OldAccNo ?? 
            acc.oldAccountNumber ?? 
            acc.OldAccountNumber ?? 
            acc.manualAccountNo ?? 
            acc.ManualAccountNo ?? 
            acc.manualNo ?? 
            acc.ManualNo ?? 
            acc.oldPassbookNo ?? 
            acc.OldPassbookNo ?? 
            acc.passbookNo ?? 
            acc.PassbookNo ?? 
            acc.oldAccountID ??
            acc.OldAccountID ??
            acc.oldPigmyAccountID ??
            acc.OldPigmyAccountID ??
            acc.member?.oldNo ?? 
            acc.member?.OldNo ?? 
            acc.member?.oldAccountNo ?? 
            acc.member?.OldAccountNo ?? 
            ''
          ).toString().trim(),
          customerName: acc.member ? [acc.member.firstName || acc.member.FirstName, acc.member.middleName || acc.member.MiddleName, acc.member.lastName || acc.member.LastName].filter(Boolean).join(' ') : (acc.customerName || acc.CustomerName || acc.memberName || acc.MemberName || 'Unknown Customer'),
          customerPhone: acc.member?.mobileNo || acc.mobileNo || '',
          customerAddress: acc.member?.address || acc.address || '',
          agentId: `agt_${rawId}`,
          agentName: currentUser.name,
          dailyTargetAmount: acc.dailyTargetAmount || acc.dailyDepositAmount || 100,
          currentBalance: acc.currentBalance ?? acc.totalDepositedAmount ?? acc.openingBalance ?? 0,
          totalCollected: acc.totalDepositedAmount || 0,
          startDate: acc.openingDate || new Date().toISOString().split('T')[0],
          maturityDate: acc.maturityDate || '2027-12-31',
          interestRatePercentage: acc.interestRate || 7.5,
          status: acc.status === 'Active' ? 'ACTIVE' : 'CLOSED',
        };
      });
        const finalAccounts = mappedAccounts.length > 0 ? mappedAccounts : [];
        setAccounts(finalAccounts);
        AsyncStorage.setItem('OFFLINE_ACCOUNTS', JSON.stringify(finalAccounts)).catch(() => {});
        return mappedAccounts;
      }
      setAccounts([]);
      return [];
    } catch (err: any) {
      console.error('Error fetching PigmyAccounts/Agent:', err);
      const cached = await AsyncStorage.getItem('OFFLINE_ACCOUNTS');
      if (cached) {
        const parsed = JSON.parse(cached);
        setAccounts(parsed);
        return parsed;
      }
      setAccounts([]);
      return [];
    } finally {
      setIsLoadingAccounts(false);
    }
  };

  const fetchAgentCustomers = async (agentIdInput: string | number): Promise<AgentCustomer[]> => {
    const rawId = agentIdInput.toString().replace('agt_', '');
    try {
      let res;
      try {
        res = await apiClient.get(`/api/PigmyApp/customers?agentId=${rawId}`);
      } catch (e) {
        res = await apiClient.get(`/api/PigmyAgents/${rawId}/customers`);
      }
      const data = res.data;
      const custList = Array.isArray(data) ? data : (data.value || data.data || []);
      if (Array.isArray(custList)) {
        const mapped: AgentCustomer[] = custList.map((c: any) => ({
          customerId: c.customerId || c.customerID || c.id,
          cifNo: c.cifNo || '',
          oldAccountNo: (c.oldAccountNo ?? c.OldAccountNo ?? c.oldNo ?? c.OldNo ?? '').toString().trim(),
          customerName: c.customerName || c.name || [c.firstName, c.middleName, c.lastName].filter(Boolean).join(' ') || 'Customer',
          mobileNo: c.mobileNo || c.phone || '',
          address: c.address || '',
          totalAccounts: c.totalAccounts || c.accountCount || 1,
          totalBalance: c.totalBalance || c.currentBalance || 0,
          accounts: c.accounts || [],
        }));
        setAgentCustomers(mapped);
        AsyncStorage.setItem('OFFLINE_CUSTOMERS', JSON.stringify(mapped)).catch(() => {});
        return mapped;
      }
      return [];
    } catch (err) {
      console.error('Error fetching Agent Customers:', err);
      const cached = await AsyncStorage.getItem('OFFLINE_CUSTOMERS');
      if (cached) {
        const parsed = JSON.parse(cached);
        setAgentCustomers(parsed);
        return parsed;
      }
      return [];
    }
  };

  useEffect(() => {
    const bootstrapAsync = async () => {
      try {
        await AsyncStorage.removeItem('AUTH_TOKEN');
        if (IS_SALES_DEMO_BUILD) {
          const savedCustomSanstha = await AsyncStorage.getItem('DEMO_SANSTHA_NAME');
          if (savedCustomSanstha && savedCustomSanstha.trim()) {
            setRuntimeSansthaName(savedCustomSanstha);
            setSansthaNameState(savedCustomSanstha.trim());
          }
        } else {
          const savedSansthaKey = (await AsyncStorage.getItem('SELECTED_SANSTHA')) as SansthaKey | null;
          if (savedSansthaKey && SANSTHA_REGISTRY[savedSansthaKey]) {
            setRuntimeSanstha(savedSansthaKey);
            setSelectedSansthaState(savedSansthaKey);
            setSansthaNameState(SANSTHA_REGISTRY[savedSansthaKey].name);
          }
          if (IS_LIVE_ONLY_BUILD) {
            await AsyncStorage.removeItem('DEMO_MODE').catch(() => {});
          }
        }
        const savedDemoMode = IS_LIVE_ONLY_BUILD ? null : await AsyncStorage.getItem('DEMO_MODE');
        const savedRole = (await AsyncStorage.getItem('CURRENT_ROLE')) as UserRole | null;
        if (savedDemoMode === 'true') {
          const demoRole: UserRole =
            savedRole === 'ADMIN' || savedRole === 'CUSTOMER' ? savedRole : 'AGENT';
          ensureDemoStoreInitialized(true);
          setIsDemoMode(true);
          setCurrentRole(demoRole);
          setCurrentUser(DEMO_USERS[demoRole]);
          setIsAuthenticated(true);
          return;
        }
        if (IS_SALES_DEMO_BUILD) {
          return;
        }
        let credentials: any = false;
        try {
          credentials = await Keychain.getGenericPassword({
            authenticationPrompt: {
              title: 'Authentication Required',
              subtitle: 'Please verify to unlock your session'
            }
          });
        } catch {
          credentials = await Keychain.getGenericPassword();
        }
        const savedAgentId = await AsyncStorage.getItem('AGENT_ID');
        if (credentials && credentials.password) {
          const token = credentials.password;
          setInMemoryAuthToken(token);
          setAuthToken('Bearer ' + token);

          const cachedUserStr = await AsyncStorage.getItem('CURRENT_USER');
          if (cachedUserStr) {
            setCurrentUser(JSON.parse(cachedUserStr));
          }

          if (savedRole === 'ADMIN') {
            setCurrentRole('ADMIN');
            setIsAuthenticated(true);
            fetchAdminSummary().catch(() => {});
          } else if (savedRole === 'CUSTOMER') {
            setCurrentRole('CUSTOMER');
            setIsAuthenticated(true);
          } else {
            setCurrentRole('AGENT');
            setIsAuthenticated(true);
            if (savedAgentId) {
              await Promise.allSettled([
                fetchAgentAccounts(savedAgentId),
                fetchAgentCustomers(savedAgentId),
                fetchLockStatus(savedAgentId),
                fetchDashboardSummary(savedAgentId),
                fetchAndReconcileTodaysCollections(savedAgentId),
                fetchAgentPickupRequests(savedAgentId),
              ]);
              fetchAgentProfile(savedAgentId).then(profile => {
                if (profile) {
                  setCurrentUser(prev => ({
                    ...prev,
                    name: profile.agentName || prev.name,
                    phone: profile.mobileNo || profile.phone || prev.phone,
                    limit: profile.limit || profile.dailyLimit || prev.limit,
                    branchId: Number(profile.branchID ?? profile.branchId ?? prev.branchId ?? 0) || prev.branchId,
                    branchName: profile.branchName || prev.branchName,
                    username: profile.userName || prev.username,
                    agentId: `agt_${savedAgentId}`,
                  }));
                }
              }).catch(() => {});
            }
          }
        }
      } catch (e) {
        console.error('Failed to load token', e);
      }
    };
    
    const loadPendingCollections = async () => {
      try {
        if ((await AsyncStorage.getItem('DEMO_MODE')) === 'true') return;
        const historyRaw = await AsyncStorage.getItem('TODAYS_COLLECTIONS_HISTORY');
        const pendingRaw = await AsyncStorage.getItem('PENDING_COLLECTIONS');
        const failedRaw = await AsyncStorage.getItem('FAILED_COLLECTIONS');
        let queue: CollectionRecord[] = [];
        
        if (historyRaw) {
          const hist: CollectionRecord[] = JSON.parse(historyRaw);
          queue = [...queue, ...hist.filter((h) => isTimestampToday(h.timestamp, h.collectionTimestamp))];
        }
        if (pendingRaw) queue = [...queue, ...JSON.parse(pendingRaw)];
        if (failedRaw) {
          const failedList: CollectionRecord[] = JSON.parse(failedRaw);
          queue = [...queue, ...failedList.map((f) => ({ ...f, syncStatus: 'SYNC_FAILED' as const }))];
        }
        
        if (queue.length > 0) {
          // Internal deduplication by unique key (receiptNo or id or syncReferenceId)
          const seenKeys = new Set<string>();
          const dedupedQueue: CollectionRecord[] = [];
          for (const item of queue) {
            const key = item.syncReferenceId || item.receiptNo || item.id;
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              dedupedQueue.push(item);
            }
          }

          setCollections(prev => {
            const existingKeys = new Set(prev.map(c => c.syncReferenceId || c.receiptNo || c.id));
            const newCollections = dedupedQueue.filter(c => !existingKeys.has(c.syncReferenceId || c.receiptNo || c.id));
            return [...newCollections, ...prev];
          });
        }
      } catch (e) {
        console.log('Error loading collections history', e);
      }
    };

    bootstrapAsync();
    loadPendingCollections();
  }, []);

  const agentId = currentUser.agentId || '';

  const persistSessionToken = async (identifier: string, token: string) => {
    try {
      await Keychain.setGenericPassword(identifier, token, {
        accessControl: Keychain.ACCESS_CONTROL.BIOMETRY_ANY_OR_DEVICE_PASSCODE
      });
    } catch {
      await Keychain.setGenericPassword(identifier, token);
    }
    await AsyncStorage.removeItem('AUTH_TOKEN');
    setInMemoryAuthToken(token);
    setAuthToken('Bearer ' + token);
  };

  const establishCustomerSession = async (data: any, fallbackIdentifier: string) => {
    const token: string = data?.token || data?.access_token || '';
    if (!token) {
      throw new Error('सर्व्हरकडून वैध लॉगिन टोकन मिळाले नाही.');
    }
    await persistSessionToken(fallbackIdentifier, token);
    await AsyncStorage.removeItem('AGENT_ID');
    await AsyncStorage.setItem('CURRENT_ROLE', 'CUSTOMER');

    const custId = String(data?.customerId ?? data?.id ?? '');
    const custUser: User = {
      id: `cst_${custId}`,
      name: data?.username || data?.customerName || fallbackIdentifier,
      email: '',
      phone: data?.mobileNo || '',
      role: 'CUSTOMER',
      accountNumber: data?.cifNo || '',
      username: data?.cifNo || data?.mobileNo || fallbackIdentifier,
    };

    await AsyncStorage.setItem('CURRENT_USER', JSON.stringify(custUser));
    setCurrentUser(custUser);
    setCurrentRole('CUSTOMER');
    setIsAuthenticated(true);
  };

  const activateCustomerTempPin = async (mobileNo: string, cifNo: string, newPin: string) => {
    const res = await apiClient.post('/api/Auth/customer/activate-temp-pin', {
      mobileNo: mobileNo.trim(),
      cifNo: cifNo.trim(),
      newPin: newPin.trim(),
    });
    await establishCustomerSession(res.data, mobileNo.trim());
  };

  const selectSanstha = async (key: SansthaKey) => {
    if (!SANSTHA_REGISTRY[key]) return;
    setRuntimeSanstha(key);
    setSelectedSansthaState(key);
    setSansthaNameState(SANSTHA_REGISTRY[key].name);
    await AsyncStorage.setItem('SELECTED_SANSTHA', key).catch(() => {});
  };

  const setDemoSansthaName = async (name: string) => {
    const cleaned = (name || '').trim();
    const resolved = cleaned.length > 0 ? cleaned : getDefaultSansthaName();
    setRuntimeSansthaName(resolved);
    setSansthaNameState(resolved);
    if (cleaned.length > 0) {
      await AsyncStorage.setItem('DEMO_SANSTHA_NAME', cleaned).catch(() => {});
    } else {
      await AsyncStorage.removeItem('DEMO_SANSTHA_NAME').catch(() => {});
    }
  };

  const resetDemoData = () => {
    if (!isDemoMode) return;
    ensureDemoStoreInitialized(true);
    setLastCreatedReceipt(null);
    setCurrentUser(DEMO_USERS[currentRole]);
  };

  const loginDemo = async (role: UserRole, _customIdentifier?: string) => {
    ensureDemoStoreInitialized(!isDemoMode);
    setInMemoryAuthToken('');
    setAuthToken('');
    setIsDemoMode(true);
    setCurrentRole(role);
    setCurrentUser(DEMO_USERS[role]);
    setIsAuthenticated(true);
    await AsyncStorage.setItem('DEMO_MODE', 'true').catch(() => {});
    await AsyncStorage.setItem('CURRENT_ROLE', role).catch(() => {});
  };

  const switchDemoRole = (role: UserRole) => {
    if (!isDemoMode) return;
    ensureDemoStoreInitialized(false);
    setCurrentRole(role);
    setCurrentUser(DEMO_USERS[role]);
    AsyncStorage.setItem('CURRENT_ROLE', role).catch(() => {});
  };

  const login = async (username?: string, password?: string, role?: UserRole, _credential?: any) => {
    setIsDemoMode(false);
    demoInitializedRef.current = false;
    await AsyncStorage.removeItem('DEMO_MODE').catch(() => {});
    const cleanUsername = (username || '').trim();
    const cleanPassword = password || '';

    if (!cleanUsername || !cleanPassword) {
      throw new Error('युजरनेम आणि पासवर्ड आवश्यक आहे.');
    }

    const response = await apiClient.post('/api/Auth/login', {
      username: cleanUsername,
      password: cleanPassword,
      ...(role === 'CUSTOMER' ? { loginAs: 'CUSTOMER' } : {}),
    });

    const token: string = response.data?.token || response.data?.access_token || '';
    if (!token) {
      throw new Error('सर्व्हरकडून वैध लॉगिन टोकन मिळाले नाही.');
    }

    const rawServerRole = String(response.data?.role || '').trim();
    const serverRoleUpper = rawServerRole.toUpperCase();

    if (serverRoleUpper === 'CUSTOMER') {
      await establishCustomerSession(response.data, cleanUsername);
      return;
    }

    await persistSessionToken(cleanUsername, token);

    let targetRole: UserRole = 'AGENT';
    let loggedInUser: User = EMPTY_USER;

    if (serverRoleUpper === 'AGENT') {
      targetRole = 'AGENT';
      const extractedAgentId = (
        response.data?.agentId ??
        response.data?.pigmyAgentID ??
        response.data?.id ??
        response.data?.userId ??
        response.data?.user?.id ??
        response.data?.agent?.agentId ??
        ''
      );
      const rawAgentId = String(extractedAgentId).replace('agt_', '').trim();
      if (!rawAgentId) {
        throw new Error('एजंट प्रोफाइल आयडी सर्व्हरकडून मिळाला नाही.');
      }

      await AsyncStorage.setItem('AGENT_ID', rawAgentId);
      await AsyncStorage.setItem('CURRENT_ROLE', 'AGENT');

      let agentDetails: any = null;
      try {
        agentDetails = await fetchAgentProfile(rawAgentId);
      } catch (e) {
        console.log('Error fetching agent details:', e);
      }

      loggedInUser = {
        id: `usr_${rawAgentId}`,
        name: agentDetails?.agentName || response.data?.name || response.data?.agentName || response.data?.username || cleanUsername,
        email: '',
        phone: agentDetails?.mobileNo || agentDetails?.phone || response.data?.mobileNo || response.data?.phone || '',
        role: 'AGENT',
        agentId: `agt_${rawAgentId}`,
        branchId: Number(agentDetails?.branchID ?? agentDetails?.branchId ?? response.data?.branchID ?? response.data?.branchId ?? 0) || undefined,
        branchName: agentDetails?.branchName || response.data?.branchName || undefined,
        limit: agentDetails?.limit || agentDetails?.dailyLimit || response.data?.limit,
        username: agentDetails?.userName || response.data?.username || cleanUsername,
      };

      await AsyncStorage.setItem('CURRENT_USER', JSON.stringify(loggedInUser));
      setCurrentUser(loggedInUser);
      setCurrentRole('AGENT');
      setIsAuthenticated(true);

      await Promise.allSettled([
        fetchAgentAccounts(rawAgentId),
        fetchAgentCustomers(rawAgentId),
        fetchLockStatus(rawAgentId),
        fetchDashboardSummary(rawAgentId),
        fetchAndReconcileTodaysCollections(rawAgentId),
        fetchAgentPickupRequests(rawAgentId),
      ]);
      return;
    }

    // Staff / Manager / Admin roles
    targetRole = 'ADMIN';
    await AsyncStorage.removeItem('AGENT_ID');
    await AsyncStorage.setItem('CURRENT_ROLE', 'ADMIN');

    const staffName = response.data?.branchName
      ? `${response.data?.username || cleanUsername} (${response.data.branchName})`
      : (response.data?.name || response.data?.username || cleanUsername);

    loggedInUser = {
      id: `usr_staff_${response.data?.username || cleanUsername}`,
      name: staffName,
      email: '',
      phone: response.data?.mobileNo || '',
      role: 'ADMIN',
      username: response.data?.username || cleanUsername,
    };

    await AsyncStorage.setItem('CURRENT_USER', JSON.stringify(loggedInUser));
    setCurrentUser(loggedInUser);
    setCurrentRole(targetRole);
    setIsAuthenticated(true);
    fetchAdminSummary().catch(() => {});
  };

  const logout = async () => {
    try {
      await Keychain.resetGenericPassword();
    } catch {}
    await AsyncStorage.multiRemove([
      'DEMO_MODE',
      'AGENT_ID',
      'AUTH_TOKEN',
      'CURRENT_ROLE',
      'CURRENT_USER',
      'CACHED_DASHBOARD_SUMMARY',
      'PENDING_COLLECTIONS',
      'FAILED_COLLECTIONS',
      'TODAYS_COLLECTIONS_HISTORY',
      'OFFLINE_ACCOUNTS',
      'OFFLINE_CUSTOMERS',
      'OFFLINE_DOORSTEP_PROFILES'
    ]);
    demoInitializedRef.current = false;
    setIsDemoMode(false);
    setInMemoryAuthToken('');
    setAuthToken('');
    setAgentCustomers([]);
    setAccounts([]);
    setCollections([]);
    setAgents([]);
    setDemoProfiles(deepClone(DEMO_DOORSTEP_PROFILES));
    setDemoPortalAccounts(deepClone(DEMO_CUSTOMER_PORTAL_DATA.accounts));
    setDemoPassbooks(deepClone(DEMO_CUSTOMER_PASSBOOKS));
    setManagerApprovals(deepClone(DEMO_MANAGER_APPROVALS));
    setManagerAgents(deepClone(DEMO_MANAGER_AGENTS));
    setManagerRemittedCashByBranch({});
    setCustomerServiceRequests(deepClone(DEMO_CUSTOMER_SERVICE_REQUESTS));
    setAgentPickupRequests(buildInitialDemoPickups());
    setServerDashboardSummary(null);
    setServerLockStatus(null);
    setCurrentUser(EMPTY_USER);
    setCurrentRole('AGENT');
    setIsAuthenticated(false);
  };

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      logout();
    });
    return () => registerUnauthorizedHandler(null);
  }, []);

  const addCollectionRecord = async (
    accountId: string,
    amount: number,
    paymentMode: 'CASH' | 'UPI' | 'BANK_TRANSFER',
    notes?: string
  ): Promise<CollectionRecord> => {
    const lockStatus = checkLockStatus();
    if (lockStatus.status === 'LOCKED') {
      throw new Error(lockStatus.message);
    }

    const account = accounts.find((a) => a.id === accountId);
    if (!account) throw new Error('Account not found');

    const rawAccountId = parsePositiveId(accountId);
    const rawAgentId = parsePositiveId(agentId || currentUser.agentId || (await AsyncStorage.getItem('AGENT_ID')));
    if (!rawAccountId) throw new Error('वैध खाते क्रमांक (Account ID) आढळला नाही.');
    if (!rawAgentId) throw new Error('एजंट आयडी उपलब्ध नाही. कृपया पुन्हा लॉगिन करा.');

    const now = new Date();
    const timestampStr = now.toLocaleDateString() + ' ' + now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const receiptNo = `RC-${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}${now.getDate().toString().padStart(2, '0')}-${Math.floor(100 + Math.random() * 900)}`;

    const newRecord: CollectionRecord = {
      id: `rec_${Date.now()}`,
      transactionId: `txn_${Math.random().toString(36).substring(2, 15)}`, 
      receiptNo,
      accountId: account.id,
      accountNumber: account.accountNumber,
      oldAccountNo: account.oldAccountNo || '',
      customerName: account.customerName,
      agentId,
      agentName: currentUser.name,
      amount,
      paymentMode,
      timestamp: timestampStr,
      collectionTimestamp: now.toISOString(),
      status: 'VERIFIED',
      syncStatus: 'SYNC_PENDING',
      notes,
    };

    // 1. Optimistic UI Update (Save to Local State)
    setAccounts((prevAccounts) =>
      prevAccounts.map((acc) =>
        acc.id === accountId
          ? {
              ...acc,
              currentBalance: acc.currentBalance + amount,
              totalCollected: acc.totalCollected + amount,
            }
          : acc
      )
    );

    setAgents((prevAgents) =>
      prevAgents.map((agt) =>
        agt.id === agentId
          ? { ...agt, todayCollectedAmount: agt.todayCollectedAmount + amount }
          : agt
      )
    );

    if (isDemoMode) {
      const syncedRecord: CollectionRecord = {
        ...newRecord,
        syncStatus: 'SYNCED',
        newBalance: account.currentBalance + amount,
      };
      setCollections((prev) => [syncedRecord, ...prev]);
      setLastCreatedReceipt(syncedRecord);

      // Auto-complete any pending Doorstep Pickup request for this customer in Demo Mode
      const normName = (syncedRecord.customerName || '').trim().toLowerCase();
      const normAcc = (syncedRecord.accountNumber || '').replace(/\s+/g, '').toLowerCase();
      const matchedReqIds = agentPickupRequests
        .filter((p) => {
          if (p.status !== 'PENDING' && p.status !== 'ASSIGNED') return false;
          const pAcc = (p.accountNo || '').replace(/\s+/g, '').toLowerCase();
          const pName = (p.customerName || '').trim().toLowerCase();
          return (normAcc && pAcc && pAcc === normAcc) || (normName && pName === normName);
        })
        .map((p) => p.linkedCustomerRequestId)
        .filter((x): x is string => Boolean(x));

      if (matchedReqIds.length > 0) {
        setAgentPickupRequests((prev) =>
          prev.map((p) =>
            p.linkedCustomerRequestId && matchedReqIds.includes(p.linkedCustomerRequestId)
              ? { ...p, status: 'COMPLETED' }
              : p
          )
        );
        setCustomerServiceRequests((prev) =>
          prev.map((req) =>
            matchedReqIds.includes(req.id) ? { ...req, status: 'COMPLETED' } : req
          )
        );
      }

      return syncedRecord;
    }

    setCollections((prev) => [newRecord, ...prev]);
    setLastCreatedReceipt(newRecord);

    // 2. Persist to AsyncStorage (Pending Queue)
    try {
      const pendingRaw = await AsyncStorage.getItem('PENDING_COLLECTIONS');
      const pendingQueue = pendingRaw ? JSON.parse(pendingRaw) : [];
      pendingQueue.push(newRecord);
      await AsyncStorage.setItem('PENDING_COLLECTIONS', JSON.stringify(pendingQueue));
    } catch (e) {
      console.error('Failed to save to pending queue', e);
    }

    // 3. Try to sync immediately
    try {
      await apiClient.post('/api/collections', {
        accountId: rawAccountId,
        pigmyAccountId: rawAccountId,
        accountNo: account.accountNumber,
        oldAccountNo: account.oldAccountNo || '',
        amount,
        timestamp: now.toISOString(),
        collectionDate: now.toISOString(),
        transactionId: newRecord.transactionId,
        offlineSync: false,
        agentId: rawAgentId,
        paymentMode
      });

      fetchDashboardSummary(rawAgentId).catch(() => {});
      fetchLockStatus(rawAgentId).catch(() => {});
      
      // If success, update local status to SYNCED
      setCollections((prev) => prev.map(c => c.id === newRecord.id ? { ...c, syncStatus: 'SYNCED' } : c));
      
      // Remove from pending queue
      const pendingRaw2 = await AsyncStorage.getItem('PENDING_COLLECTIONS');
      if (pendingRaw2) {
        const pendingQueue2 = JSON.parse(pendingRaw2).filter((c: CollectionRecord) => c.id !== newRecord.id);
        await AsyncStorage.setItem('PENDING_COLLECTIONS', JSON.stringify(pendingQueue2));
      }
      
    } catch (err: any) {
      if (err?.response) {
        // Explicit server rejection (4xx/5xx): rollback optimistic state and surface error instead of hiding offline
        const pendingRaw2 = await AsyncStorage.getItem('PENDING_COLLECTIONS');
        if (pendingRaw2) {
          const pendingQueue2 = JSON.parse(pendingRaw2).filter((c: CollectionRecord) => c.id !== newRecord.id);
          await AsyncStorage.setItem('PENDING_COLLECTIONS', JSON.stringify(pendingQueue2));
        }
        setCollections((prev) => prev.filter((c) => c.id !== newRecord.id));
        setLastCreatedReceipt((prev) => (prev?.id === newRecord.id ? null : prev));
        setAccounts((prevAccounts) =>
          prevAccounts.map((acc) =>
            acc.id === accountId
              ? {
                  ...acc,
                  currentBalance: Math.max(0, acc.currentBalance - amount),
                  totalCollected: Math.max(0, acc.totalCollected - amount),
                }
              : acc
          )
        );
        setAgents((prevAgents) =>
          prevAgents.map((agt) =>
            agt.id === agentId
              ? { ...agt, todayCollectedAmount: Math.max(0, agt.todayCollectedAmount - amount) }
              : agt
          )
        );
        const status = err.response.status;
        const data = err.response.data;
        const serverMsg =
          (typeof data === 'string' && data.trim()) ||
          (data?.message ? String(data.message) : '') ||
          (data?.title ? String(data.title) : '') ||
          (status === 403
            ? 'वसुलीची परवानगी नाही किंवा एजंट खाते लॉक आहे.'
            : `सर्व्हर त्रुटी (HTTP ${status}) — पावती सेव्ह झाली नाही.`);
        if (
          status === 403 ||
          data?.status === 'LOCKED' ||
          serverMsg.includes('लॉक') ||
          serverMsg.toLowerCase().includes('locked')
        ) {
          setServerLockStatus({
            agentId: rawAgentId,
            collect_Pigmi: 0,
            is_pending: 1,
            status: 'LOCKED',
            message: serverMsg,
            previousDaysCollectionDetails: [],
          });
        }
        throw new Error(serverMsg);
      }
      console.warn('Network error (offline), keeping as SYNC_PENDING. Will sync later.', err?.message);
    }

    return newRecord;
  };

  const fetchCustomerDoorstepProfile = async (
    customerIdInput: string | number,
    hintAccount?: PigmiAccount
  ): Promise<CustomerDoorstepProfile> => {
    if (isDemoMode) {
      const cleanIn = String(customerIdInput ?? '').replace(/^cst_/i, '').replace(/^acc_/i, '').trim();
      const hintCustId = hintAccount?.customerId ? String(hintAccount.customerId).replace(/^cst_/i, '') : '';
      const directProfile =
        (hintCustId && demoProfiles[hintCustId]) ||
        (cleanIn && demoProfiles[cleanIn]) ||
        Object.values(demoProfiles).find(
          (p) =>
            (hintAccount?.cifNo && p.cifNo.toUpperCase() === hintAccount.cifNo.toUpperCase()) ||
            (hintAccount?.accountNumber &&
              p.pigmyAccounts.some((pa) => pa.accountNo === hintAccount.accountNumber)) ||
            p.pigmyAccounts.some((pa) => String(pa.accountId) === cleanIn)
        );
      if (directProfile) {
        return deepClone(directProfile);
      }
      if (hintAccount) {
        const parsedAccId = parsePositiveId(hintAccount.id) || 999;
        return {
          customerId: hintAccount.customerId || parsedAccId,
          cifNo: hintAccount.cifNo || `CIF-${parsedAccId}`,
          customerName: hintAccount.customerName,
          mobileNo: hintAccount.customerPhone || '',
          address: hintAccount.customerAddress || '',
          pigmyAccounts: [
            {
              accountId: parsedAccId,
              accountNo: hintAccount.accountNumber,
              oldAccountNo: hintAccount.oldAccountNo,
              productType: 'PIGMY',
              productTitle: 'दैनिक ठेव (Pigmy)',
              schemeName: 'दैनंदिन पिग्मी योजना',
              currentBalance: hintAccount.currentBalance,
              targetAmount: hintAccount.dailyTargetAmount || 100,
              isAgentAllowed: true,
              status: 'Active',
            },
          ],
          loanAccounts: [],
          savingAccounts: [],
          rdAccounts: [],
          totalPermittedAccounts: 1,
        };
      }
    }
    const resolvedAgentId = parsePositiveId(currentUser.agentId || (await AsyncStorage.getItem('AGENT_ID')));
    const rawAgentId = resolvedAgentId ? String(resolvedAgentId) : '';
    const inputStr = (customerIdInput ?? '').toString();

    // 1. Resolve actual CustomerID
    let cleanCustId = '';
    let targetCustomer = agentCustomers.find(c => String(c.customerId) === inputStr || (c.cifNo && c.cifNo === inputStr));

    // If input is an account ID (starts with "acc_") or hintAccount is provided, do NOT treat pigmyAccountId as customerId!
    const effectiveAcc = hintAccount || (inputStr.startsWith('acc_') ? accounts.find(a => a.id === inputStr) : undefined);
    if (effectiveAcc) {
      if (effectiveAcc.customerId) {
        cleanCustId = effectiveAcc.customerId.toString().replace('cst_', '');
      } else if (effectiveAcc.cifNo) {
        const foundCust = agentCustomers.find(c => c.cifNo && c.cifNo.trim().toUpperCase() === effectiveAcc.cifNo?.trim().toUpperCase());
        if (foundCust?.customerId) {
          cleanCustId = foundCust.customerId.toString().replace('cst_', '');
          targetCustomer = foundCust;
        }
      }
    }

    if (!cleanCustId) {
      cleanCustId = inputStr.replace('cst_', '').replace('acc_', '');
    }

    // 2. Try API call with resolved customerId
    try {
      if (rawAgentId && cleanCustId && cleanCustId !== '0') {
        const res = await apiClient.get(`/api/PigmyApp/customers/${cleanCustId}/doorstep-profile?agentId=${rawAgentId}`);
        if (res.data && (res.data.pigmyAccounts || res.data.loanAccounts || res.data.savingAccounts || res.data.rdAccounts)) {
          // Safety guard: If we have an expected CIF, verify match to prevent loading wrong customer
          const expectedCif = targetCustomer?.cifNo || effectiveAcc?.cifNo;
          const returnedCif = res.data.cifNo;
          if (expectedCif && returnedCif && expectedCif.trim().toUpperCase() !== returnedCif.trim().toUpperCase()) {
            console.warn('Safety guard: blocked mismatched profile! Expected CIF:', expectedCif, 'Returned CIF:', returnedCif);
          } else {
            // Ensure effectiveAcc is included in pigmyAccounts if not already there
            if (effectiveAcc) {
              const effectiveAccIdNum = parseInt(effectiveAcc.id.replace('acc_', ''), 10);
              const exists = res.data.pigmyAccounts?.some((p: any) => 
                p.accountId === effectiveAccIdNum || p.accountNo === effectiveAcc.accountNumber
              );
              if (!exists && res.data.pigmyAccounts && Number.isFinite(effectiveAccIdNum) && effectiveAccIdNum > 0) {
                res.data.pigmyAccounts.unshift({
                  accountId: effectiveAccIdNum,
                  accountNo: effectiveAcc.accountNumber,
                  productType: 'PIGMY',
                  productTitle: 'दैनिक ठेव (Pigmy)',
                  schemeName: 'दैनंदिन पिग्मी योजना',
                  currentBalance: effectiveAcc.currentBalance,
                  targetAmount: effectiveAcc.dailyTargetAmount || 100,
                  isAgentAllowed: true,
                  oldAccountNo: effectiveAcc.oldAccountNo,
                  status: effectiveAcc.status
                });
              }
            }
            // Cache profile locally so offline agents can still view Loan/Saving/RD accounts
            try {
              const cacheRaw = await AsyncStorage.getItem('OFFLINE_DOORSTEP_PROFILES');
              const cacheMap = cacheRaw ? JSON.parse(cacheRaw) : {};
              cacheMap[String(cleanCustId)] = res.data;
              if (res.data.cifNo) cacheMap[`cif_${String(res.data.cifNo).trim().toUpperCase()}`] = res.data;
              await AsyncStorage.setItem('OFFLINE_DOORSTEP_PROFILES', JSON.stringify(cacheMap));
            } catch {}
            return res.data;
          }
        }
      }
    } catch (e: any) {
      console.warn('doorstep-profile API request failed, checking offline cache / fallback profile', e?.message);
      try {
        const cacheRaw = await AsyncStorage.getItem('OFFLINE_DOORSTEP_PROFILES');
        if (cacheRaw) {
          const cacheMap = JSON.parse(cacheRaw);
          const cifKey = (targetCustomer?.cifNo || effectiveAcc?.cifNo || '').trim().toUpperCase();
          const cachedProfile =
            (cleanCustId && cacheMap[String(cleanCustId)]) ||
            (cifKey && cacheMap[`cif_${cifKey}`]);
          if (cachedProfile) {
            return cachedProfile;
          }
        }
      } catch {}
    }

    // 3. Fallback profile: guaranteed to use the correct customer & account
    const matchedPigmy = effectiveAcc ? [effectiveAcc] : accounts.filter(a => 
      a.id === `acc_${cleanCustId}` || 
      a.accountNumber === cleanCustId || 
      a.cifNo === cleanCustId ||
      (a.customerId && String(a.customerId) === String(cleanCustId)) ||
      a.customerName.toLowerCase().includes(cleanCustId.toLowerCase())
    );

    const fallbackCustomer = targetCustomer || agentCustomers.find(c => String(c.customerId) === String(cleanCustId));
    const mobileNo = fallbackCustomer?.mobileNo || (matchedPigmy[0] as any)?.customerPhone || '';
    const address = fallbackCustomer?.address || (matchedPigmy[0] as any)?.customerAddress || '';

    return {
      customerId: cleanCustId || targetCustomer?.customerId || '',
      cifNo: fallbackCustomer?.cifNo || matchedPigmy[0]?.cifNo || `CIF-${cleanCustId}`,
      customerName: fallbackCustomer?.customerName || matchedPigmy[0]?.customerName || 'ग्राहक (Customer)',
      mobileNo,
      address,
      pigmyAccounts: matchedPigmy
        .map(p => ({ p, parsedId: parsePositiveId(p.id) }))
        .filter((entry): entry is { p: PigmiAccount; parsedId: number } => entry.parsedId !== null)
        .map(({ p, parsedId }) => ({
          accountId: parsedId,
          accountNo: p.accountNumber,
          productType: 'PIGMY',
          productTitle: 'दैनिक ठेव (Pigmy)',
          schemeName: 'दैनंदिन पिग्मी योजना',
          currentBalance: p.currentBalance,
          targetAmount: p.dailyTargetAmount || 100,
        isAgentAllowed: true,
        oldAccountNo: p.oldAccountNo,
        status: p.status
      })),
      loanAccounts: [],
      savingAccounts: [],
      rdAccounts: [],
      totalPermittedAccounts: matchedPigmy.length
    };
  };

  const collectMultiProduct = async (params: {
    productType: ProductType;
    accountId: number | string;
    accountNo: string;
    oldAccountNo?: string;
    customerName: string;
    customerPhone?: string;
    amount: number;
    paymentMode: 'CASH' | 'UPI' | 'BANK_TRANSFER';
    remarks?: string;
    latitude?: string;
    longitude?: string;
  }): Promise<CollectionRecord> => {
    const lockStatus = checkLockStatus();
    if (lockStatus.status === 'LOCKED') {
      throw new Error(lockStatus.message);
    }

    const {
      productType,
      accountId,
      accountNo,
      oldAccountNo,
      customerName,
      customerPhone,
      amount,
      paymentMode,
      remarks,
      latitude,
      longitude
    } = params;

    // Enforce Agent Cash-in-Hand limit for CASH collections (UPI is always allowed)
    if (paymentMode === 'CASH') {
      const cashLimit = currentUser.limit || 20000;
      const curSummary = getDashboardSummary();
      const curCashInHand = curSummary.pendingCashInHand ?? curSummary.closingBalance ?? 0;
      if (cashLimit > 0 && curCashInHand + amount > cashLimit) {
        const remaining = Math.max(0, cashLimit - curCashInHand);
        throw new Error(
          `रोख मर्यादा (₹${cashLimit.toLocaleString('en-IN')}) ओलांडत आहे! सध्या रोख शिल्लक मर्यादा ₹${remaining.toLocaleString('en-IN')} उरली आहे. कृपया शाखेत रक्कम जमा करा किंवा UPI मोड निवडा.`
        );
      }
    }

    const rawAgentId = parsePositiveId(currentUser.agentId || (await AsyncStorage.getItem('AGENT_ID')));
    const rawAccountId = parsePositiveId(accountId);
    if (!rawAgentId) {
      throw new Error('एजंट आयडी उपलब्ध नाही. कृपया पुन्हा लॉगिन करा.');
    }
    if (!rawAccountId) {
      throw new Error('वैध खाते क्रमांक (Account ID) आढळला नाही.');
    }

    const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });

    const now = new Date();
    const timestampStr = now.toLocaleDateString() + ' ' + now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const ymd = `${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}${now.getDate().toString().padStart(2, '0')}`;
    const timeStr = `${now.getHours().toString().padStart(2, '0')}${now.getMinutes().toString().padStart(2, '0')}${now.getSeconds().toString().padStart(2, '0')}`;

    let prefix = 'PG';
    let productTitle = 'दैनिक ठेव (Pigmy)';
    if (productType === 'LOAN') { prefix = 'LN'; productTitle = 'कर्ज हप्ता (Loan EMI)'; }
    else if (productType === 'SAVING') { prefix = 'SB'; productTitle = 'बचत ठेव (Saving)'; }
    else if (productType === 'RD') { prefix = 'RD'; productTitle = 'आवर्ती ठेव (RD)'; }

    const defaultReceiptNo = `${prefix}-AGT-${rawAgentId}-${ymd}${timeStr}`;

    let newRecord: CollectionRecord = {
      id: `rec_${Date.now()}`,
      transactionId: `txn_${Math.random().toString(36).substring(2, 15)}`,
      syncReferenceId: uuid,
      receiptNo: defaultReceiptNo,
      accountId,
      accountNumber: accountNo,
      oldAccountNo: oldAccountNo || '',
      customerName,
      customerPhone: customerPhone || '',
      agentId: currentUser.agentId || `agt_${rawAgentId}`,
      agentName: currentUser.name,
      amount,
      productType,
      productTitle,
      paymentMode,
      timestamp: timestampStr,
      collectionTimestamp: now.toISOString(),
      status: 'VERIFIED',
      syncStatus: 'SYNC_PENDING',
      notes: remarks || '',
      remarks: remarks || '',
    };

    // 1. Optimistic Local State Update
    if (productType === 'PIGMY') {
      setAccounts(prevAccounts =>
        prevAccounts.map(acc =>
          acc.id === String(accountId) || acc.id === `acc_${accountId}` || acc.accountNumber === accountNo
            ? {
                ...acc,
                currentBalance: acc.currentBalance + amount,
                totalCollected: acc.totalCollected + amount,
              }
            : acc
        )
      );
    }

    setAgents(prevAgents =>
      prevAgents.map(agt =>
        agt.id === agentId
          ? { ...agt, todayCollectedAmount: agt.todayCollectedAmount + amount }
          : agt
      )
    );

    if (isDemoMode) {
      const syncedRecord: CollectionRecord = {
        ...newRecord,
        syncStatus: 'SYNCED',
      };

      // Compute scheme-aware interest & principal split synchronously from current demoProfiles snapshot
      let matchedDemoLoan: {
        currentBalance: number;
        interestRate?: number;
        penaltyInterestRate?: number;
        schemeName?: string;
        calculationMethod?: any;
      } | null = null;
      if (productType === 'LOAN') {
        for (const prof of Object.values(demoProfiles)) {
          const lAcc = prof.loanAccounts.find(
            (a) => String(a.accountId) === String(rawAccountId) || a.accountNo === accountNo
          );
          if (lAcc) {
            matchedDemoLoan = lAcc;
            break;
          }
        }
      }

      const loanSplit =
        productType === 'LOAN'
          ? calculateLoanPaymentSplit({
              amount,
              outstandingPrincipal: matchedDemoLoan?.currentBalance ?? amount,
              annualRate: matchedDemoLoan?.interestRate ?? 13.5,
              penaltyRate: matchedDemoLoan?.penaltyInterestRate ?? 0,
              daysSinceLastPaid: 30,
              method: inferLoanCalculationMethod(
                matchedDemoLoan?.schemeName,
                matchedDemoLoan?.calculationMethod
              ),
            })
          : null;
      const principalPart = loanSplit ? loanSplit.principalCollected : 0;
      if (loanSplit) {
        syncedRecord.overdueInterestCollected = loanSplit.overdueInterestCollected;
        syncedRecord.regularInterestCollected = loanSplit.regularInterestCollected;
        syncedRecord.principalCollected = loanSplit.principalCollected;
        syncedRecord.newPrincipalBalance = loanSplit.newPrincipalBalance;
      }

      // Compute updated balance synchronously from current demoProfiles snapshot
      let updatedBalance: number | undefined;
      for (const prof of Object.values(demoProfiles)) {
        if (productType === 'PIGMY') {
          const pAcc = prof.pigmyAccounts.find(
            (a) => String(a.accountId) === String(rawAccountId) || a.accountNo === accountNo
          );
          if (pAcc) {
            updatedBalance = pAcc.currentBalance + amount;
            break;
          }
        } else if (productType === 'SAVING') {
          const sAcc = prof.savingAccounts.find(
            (a) => String(a.accountId) === String(rawAccountId) || a.accountNo === accountNo
          );
          if (sAcc) {
            updatedBalance = sAcc.currentBalance + amount;
            break;
          }
        } else if (productType === 'RD') {
          const rAcc = prof.rdAccounts.find(
            (a) => String(a.accountId) === String(rawAccountId) || a.accountNo === accountNo
          );
          if (rAcc) {
            updatedBalance = rAcc.currentBalance + amount;
            syncedRecord.paidInstallments = (rAcc.paidInstallments || 0) + 1;
            syncedRecord.totalDepositedAmount = updatedBalance;
            break;
          }
        } else if (productType === 'LOAN') {
          const lAcc = prof.loanAccounts.find(
            (a) => String(a.accountId) === String(rawAccountId) || a.accountNo === accountNo
          );
          if (lAcc) {
            updatedBalance = Math.max(0, lAcc.currentBalance - principalPart);
            syncedRecord.newPrincipalBalance = updatedBalance;
            break;
          }
        }
      }

      // 1. Update Demo Doorstep Profiles
      setDemoProfiles((prev) => {
        const next = deepClone(prev);
        for (const key of Object.keys(next)) {
          const prof = next[key];
          if (productType === 'PIGMY') {
            const pAcc = prof.pigmyAccounts.find(
              (a) => String(a.accountId) === String(rawAccountId) || a.accountNo === accountNo
            );
            if (pAcc) pAcc.currentBalance += amount;
          } else if (productType === 'SAVING') {
            const sAcc = prof.savingAccounts.find(
              (a) => String(a.accountId) === String(rawAccountId) || a.accountNo === accountNo
            );
            if (sAcc) sAcc.currentBalance += amount;
          } else if (productType === 'RD') {
            const rAcc = prof.rdAccounts.find(
              (a) => String(a.accountId) === String(rawAccountId) || a.accountNo === accountNo
            );
            if (rAcc) {
              rAcc.currentBalance += amount;
              rAcc.paidInstallments = (rAcc.paidInstallments || 0) + 1;
            }
          } else if (productType === 'LOAN') {
            const lAcc = prof.loanAccounts.find(
              (a) => String(a.accountId) === String(rawAccountId) || a.accountNo === accountNo
            );
            if (lAcc) {
              lAcc.currentBalance = Math.max(0, lAcc.currentBalance - principalPart);
            }
          }
        }
        return next;
      });

      // 2. Sync matching Customer Portal Account Balance
      setDemoPortalAccounts((prev) => {
        const next = deepClone(prev);
        const listKey =
          productType === 'PIGMY'
            ? 'pigmyAccounts'
            : productType === 'SAVING'
            ? 'savingAccounts'
            : productType === 'RD'
            ? 'rdAccounts'
            : 'loanAccounts';
        const match = next[listKey].find(
          (a) => Number(a.accountId) === Number(rawAccountId) || a.accountNo === accountNo
        );
        if (match) {
          if (productType === 'LOAN') {
            match.balance = Math.max(0, match.balance - principalPart);
            if (match.paidInstallments !== undefined) {
              match.paidInstallments += 1;
            }
          } else {
            match.balance += amount;
            if (productType === 'RD' && match.paidInstallments !== undefined) {
              match.paidInstallments += 1;
            }
          }
        }
        return next;
      });

      // 3. Prepend transaction to Customer Passbook
      const pbKey = `${productType}_${rawAccountId}`;
      setDemoPassbooks((prev) => {
        const next = deepClone(prev);
        const existing = next[pbKey] || {
          productType,
          accountNo,
          currentBalance: updatedBalance ?? amount,
          transactions: [],
        };
        const newBal =
          productType === 'LOAN'
            ? Math.max(0, existing.currentBalance - principalPart)
            : existing.currentBalance + amount;
        existing.currentBalance = newBal;
        existing.transactions.unshift({
          id: Date.now(),
          date: timestampStr,
          type: productType === 'LOAN' ? 'EMI_PAYMENT' : productType === 'RD' ? 'INSTALLMENT' : 'DEPOSIT',
          crAmount: amount,
          drAmount: 0,
          balance: newBal,
          narration: `${remarks || productTitle} (${paymentMode}) • एजंट: ${currentUser.name}`,
          reference: defaultReceiptNo,
        });
        next[pbKey] = existing;
        return next;
      });

      // 4. Sync Manager Field Agent Control metrics (Cash-in-hand / Cash vs UPI split)
      setManagerAgents((prev) =>
        prev.map((ma) => {
          if (ma.id !== (currentUser.agentId || 'agt_2')) return ma;
          const isCash = paymentMode === 'CASH';
          return {
            ...ma,
            todayCollectedAmount: ma.todayCollectedAmount + amount,
            todayCashAmount: ma.todayCashAmount + (isCash ? amount : 0),
            todayUpiAmount: ma.todayUpiAmount + (isCash ? 0 : amount),
            cashInHand: ma.cashInHand + (isCash ? amount : 0),
          };
        })
      );

      if (updatedBalance !== undefined && productType !== 'LOAN') {
        syncedRecord.newBalance = updatedBalance;
      }

      setCollections((prev) => [syncedRecord, ...prev]);
      setLastCreatedReceipt(syncedRecord);

      // Auto-complete any pending Doorstep Pickup request for this customer in Demo Mode
      const normName = (syncedRecord.customerName || '').trim().toLowerCase();
      const normAcc = (syncedRecord.accountNumber || '').replace(/\s+/g, '').toLowerCase();
      const matchedReqIds = agentPickupRequests
        .filter((p) => {
          if (p.status !== 'PENDING' && p.status !== 'ASSIGNED') return false;
          const pAcc = (p.accountNo || '').replace(/\s+/g, '').toLowerCase();
          const pName = (p.customerName || '').trim().toLowerCase();
          return (normAcc && pAcc && pAcc === normAcc) || (normName && pName === normName);
        })
        .map((p) => p.linkedCustomerRequestId)
        .filter((x): x is string => Boolean(x));

      if (matchedReqIds.length > 0) {
        setAgentPickupRequests((prev) =>
          prev.map((p) =>
            p.linkedCustomerRequestId && matchedReqIds.includes(p.linkedCustomerRequestId)
              ? { ...p, status: 'COMPLETED' }
              : p
          )
        );
        setCustomerServiceRequests((prev) =>
          prev.map((req) =>
            matchedReqIds.includes(req.id) ? { ...req, status: 'COMPLETED' } : req
          )
        );
      }

      return syncedRecord;
    }

    setCollections(prev => [newRecord, ...prev]);
    setLastCreatedReceipt(newRecord);

    // 2. Persist to AsyncStorage (Pending Queue)
    try {
      const pendingRaw = await AsyncStorage.getItem('PENDING_COLLECTIONS');
      const pendingQueue = pendingRaw ? JSON.parse(pendingRaw) : [];
      pendingQueue.push(newRecord);
      await AsyncStorage.setItem('PENDING_COLLECTIONS', JSON.stringify(pendingQueue));
    } catch (e) {
      console.error('Failed to save to pending queue', e);
    }

    // 3. API Dispatch per Product
    try {
      let response: any = null;
      if (productType === 'LOAN') {
        response = await apiClient.post('/api/PigmyApp/collect-loan-emi', {
          agentId: rawAgentId,
          loanAccountId: rawAccountId,
          amount,
          paymentMode,
          syncReferenceId: uuid,
          receiptNo: defaultReceiptNo,
          latitude: latitude || undefined,
          longitude: longitude || undefined,
          collectionDate: now.toISOString(),
          remarks: remarks || 'हप्ता वसुली'
        });

        if (response?.data) {
          const d = response.data;
          newRecord.receiptNo = d.receiptNo || newRecord.receiptNo;
          newRecord.overdueInterestCollected = d.overdueInterestCollected ?? 0;
          newRecord.regularInterestCollected = d.regularInterestCollected ?? 0;
          newRecord.principalCollected = d.principalCollected ?? (amount - (d.regularInterestCollected || 0));
          newRecord.newPrincipalBalance = d.newPrincipalBalance;
        }
      } else if (productType === 'SAVING') {
        response = await apiClient.post('/api/PigmyApp/collect-saving', {
          agentId: rawAgentId,
          savingAccountId: rawAccountId,
          amount,
          paymentMode,
          syncReferenceId: uuid,
          receiptNo: defaultReceiptNo,
          remarks: remarks || 'बचत ठेव'
        });

        if (response?.data) {
          const d = response.data;
          newRecord.voucherNo = d.voucherNo;
          newRecord.receiptNo = d.voucherNo || newRecord.receiptNo;
          newRecord.newBalance = d.newBalance;
        }
      } else if (productType === 'RD') {
        response = await apiClient.post('/api/PigmyApp/collect-rd', {
          agentId: rawAgentId,
          rdAccountId: rawAccountId,
          amount,
          paymentMode,
          syncReferenceId: uuid,
          receiptNo: defaultReceiptNo,
          remarks: remarks || 'आरडी हप्ता'
        });

        if (response?.data) {
          const d = response.data;
          newRecord.paidInstallments = d.paidInstallments;
          newRecord.totalDepositedAmount = d.totalDepositedAmount;
        }
      } else {
        // PIGMY
        try {
          response = await apiClient.post('/api/PigmyApp/collect', {
            agentId: rawAgentId,
            pigmyAccountId: rawAccountId,
            amount,
            paymentMode,
            transactionId: newRecord.transactionId,
            syncReferenceId: uuid,
            receiptNo: defaultReceiptNo,
            remarks: remarks || 'दैनिक ठेव'
          });
        } catch (pigmyErr: any) {
          const pStatus = pigmyErr?.response?.status;
          // Only fall back to legacy /api/collections if /api/PigmyApp/collect endpoint is unavailable (404/405)
          if (pStatus === 404 || pStatus === 405) {
            response = await apiClient.post('/api/collections', {
              accountId: rawAccountId,
              pigmyAccountId: rawAccountId,
              accountNo,
              oldAccountNo: oldAccountNo || '',
              amount,
              timestamp: now.toISOString(),
              transactionId: newRecord.transactionId,
              syncReferenceId: uuid,
              receiptNo: defaultReceiptNo,
              offlineSync: false,
              agentId: rawAgentId,
              paymentMode
            });
          } else {
            throw pigmyErr;
          }
        }

        if (response?.data) {
          if (response.data.receiptNo) newRecord.receiptNo = response.data.receiptNo;
          if (response.data.currentBalance !== undefined) newRecord.newBalance = response.data.currentBalance;
        }
      }

      // Mark as SYNCED
      newRecord.syncStatus = 'SYNCED';
      setCollections(prev => prev.map(c => c.id === newRecord.id ? { ...newRecord, syncStatus: 'SYNCED' } : c));
      setLastCreatedReceipt({ ...newRecord, syncStatus: 'SYNCED' });

      // Remove from pending queue
      const pendingRaw2 = await AsyncStorage.getItem('PENDING_COLLECTIONS');
      if (pendingRaw2) {
        const pendingQueue2 = JSON.parse(pendingRaw2).filter((c: CollectionRecord) => c.id !== newRecord.id);
        await AsyncStorage.setItem('PENDING_COLLECTIONS', JSON.stringify(pendingQueue2));
      }

      fetchDashboardSummary(rawAgentId).catch(() => {});
      fetchLockStatus(rawAgentId).catch(() => {});

      // Auto-complete matching pending Doorstep Pickup request in Live Mode as well
      const normNameLive = (customerName || '').trim().toLowerCase();
      const normAccLive = (accountNo || '').replace(/\s+/g, '').toLowerCase();
      const matchedLivePickups = agentPickupRequests.filter((p) => {
        if (p.status !== 'PENDING' && p.status !== 'ASSIGNED') return false;
        const pAcc = (p.accountNo || '').replace(/\s+/g, '').toLowerCase();
        const pName = (p.customerName || '').trim().toLowerCase();
        return (normAccLive && pAcc && pAcc === normAccLive) || (normNameLive && pName === normNameLive);
      });
      matchedLivePickups.forEach((p) => {
        updatePickupRequestStatus(p.id, 'COMPLETED', `पावती क्र. ${newRecord.receiptNo}`).catch(() => {});
      });

    } catch (err: any) {
      if (err?.response) {
        // Server explicitly rejected the request (4xx/5xx): NEVER hide as "Saved Offline"!
        const pendingRaw2 = await AsyncStorage.getItem('PENDING_COLLECTIONS');
        if (pendingRaw2) {
          const pendingQueue2 = JSON.parse(pendingRaw2).filter((c: CollectionRecord) => c.id !== newRecord.id);
          await AsyncStorage.setItem('PENDING_COLLECTIONS', JSON.stringify(pendingQueue2));
        }
        setCollections(prev => prev.filter(c => c.id !== newRecord.id));
        setLastCreatedReceipt(prev => (prev?.id === newRecord.id ? null : prev));

        // Rollback optimistic local balances
        if (productType === 'PIGMY') {
          setAccounts(prevAccounts =>
            prevAccounts.map(acc =>
              acc.id === String(accountId) || acc.id === `acc_${accountId}` || acc.accountNumber === accountNo
                ? {
                    ...acc,
                    currentBalance: Math.max(0, acc.currentBalance - amount),
                    totalCollected: Math.max(0, acc.totalCollected - amount),
                  }
                : acc
            )
          );
        }
        setAgents(prevAgents =>
          prevAgents.map(agt =>
            agt.id === agentId
              ? { ...agt, todayCollectedAmount: Math.max(0, agt.todayCollectedAmount - amount) }
              : agt
          )
        );

        const status = err.response.status;
        const data = err.response.data;
        let serverMsg = '';
        if (typeof data === 'string' && data.trim()) {
          serverMsg = data.trim();
        } else if (data?.message) {
          serverMsg = String(data.message);
        } else if (data?.errors && typeof data.errors === 'object') {
          const firstErr = Object.values(data.errors).flat().find(Boolean);
          if (firstErr) serverMsg = String(firstErr);
        } else if (data?.title) {
          serverMsg = String(data.title);
        }
        if (!serverMsg) {
          serverMsg =
            status === 403
              ? 'वसुलीची परवानगी नाही किंवा एजंट खाते लॉक आहे.'
              : `सर्व्हर त्रुटी (HTTP ${status}) — पावती सेव्ह झाली नाही.`;
        }

        if (
          status === 403 ||
          data?.status === 'LOCKED' ||
          serverMsg.includes('लॉक') ||
          serverMsg.toLowerCase().includes('locked')
        ) {
          setServerLockStatus({
            agentId: rawAgentId,
            collect_Pigmi: 0,
            is_pending: 1,
            status: 'LOCKED',
            message: serverMsg,
            previousDaysCollectionDetails: []
          });
        }
        throw new Error(serverMsg);
      } else {
        // Genuine offline / network timeout: keep in AsyncStorage queue for auto-sync
        console.warn('Network error (offline), keeping as SYNC_PENDING. Will sync later.', err?.message);
      }
    }

    return newRecord;
  };

  const clearLastReceipt = () => setLastCreatedReceipt(null);

  const fetchDashboardSummary = async (agentIdInput?: string | number): Promise<DashboardSummary> => {
    if (isDemoMode) {
      return getDashboardSummary();
    }
    const rawId = (agentIdInput || currentUser.agentId || (await AsyncStorage.getItem('AGENT_ID')) || '').toString().replace('agt_', '');
    try {
      const res = await apiClient.get('/api/dashboard/summary', {
        params: rawId ? { agentId: rawId } : undefined,
      });
      const d = res.data || {};
      const summary: DashboardSummary = {
        date: d.date || new Date().toISOString().split('T')[0],
        openingBalance: Number(d.openingBalance ?? 0),
        todaysCollection: Number(d.todaysCollection ?? 0),
        todaysRemittance: Number(d.todaysRemittance ?? 0),
        totalReceipts: Number(d.totalReceipts ?? 0),
        closingBalance: Number(d.closingBalance ?? d.pendingCashInHand ?? 0),
        pendingCashInHand: Number(d.pendingCashInHand ?? d.closingBalance ?? 0),
        lockStatus: d.lockStatus,
        isLocked: Boolean(d.isLocked),
      };
      setServerDashboardSummary(summary);
      AsyncStorage.setItem('CACHED_DASHBOARD_SUMMARY', JSON.stringify(summary)).catch(() => {});
      return summary;
    } catch (err: any) {
      console.warn('Failed to fetch dashboard summary from server:', err?.message);
      const cachedRaw = await AsyncStorage.getItem('CACHED_DASHBOARD_SUMMARY').catch(() => null);
      if (cachedRaw) {
        const parsed: DashboardSummary = JSON.parse(cachedRaw);
        setServerDashboardSummary(parsed);
        return parsed;
      }
      return getDashboardSummary();
    }
  };

  const getDashboardSummary = (): DashboardSummary => {
    const rawId = (currentUser.agentId || agentId || '').toString().replace('agt_', '');
    const pendingLocal = collections.filter(c =>
      c.syncStatus === 'SYNC_PENDING' &&
      (!rawId || !c.agentId || c.agentId === `agt_${rawId}` || c.agentId === rawId || c.agentId.replace('agt_', '') === rawId)
    );
    const pendingSum = pendingLocal.reduce((sum, c) => sum + c.amount, 0);
    const pendingCashSum = pendingLocal
      .filter((c) => c.paymentMode === 'CASH')
      .reduce((sum, c) => sum + c.amount, 0);

    if (serverDashboardSummary) {
      const opening = serverDashboardSummary.openingBalance || 0;
      const todaysCollection = (serverDashboardSummary.todaysCollection || 0) + pendingSum;
      const todaysRemittance = serverDashboardSummary.todaysRemittance || 0;
      const baseCashInHand = serverDashboardSummary.pendingCashInHand ?? serverDashboardSummary.closingBalance ?? 0;
      const cashInHand = Math.max(0, baseCashInHand + pendingCashSum);
      return {
        ...serverDashboardSummary,
        openingBalance: opening,
        todaysCollection,
        totalReceipts: (serverDashboardSummary.totalReceipts || 0) + pendingLocal.length,
        closingBalance: cashInHand,
        pendingCashInHand: cashInHand,
      };
    }

    const myCollections = collections.filter(c =>
      c.syncStatus !== 'SYNC_FAILED' &&
      isTimestampToday(c.timestamp, c.collectionTimestamp) &&
      (!rawId || !c.agentId || c.agentId === `agt_${rawId}` || c.agentId === rawId || c.agentId.replace('agt_', '') === rawId)
    );
    const todaysCollection = myCollections.reduce((sum, c) => sum + c.amount, 0);
    const cashOnlyCollection = myCollections
      .filter((c) => c.paymentMode === 'CASH')
      .reduce((sum, c) => sum + c.amount, 0);
    return {
      date: new Date().toISOString().split('T')[0],
      openingBalance: 0,
      todaysCollection,
      todaysRemittance: 0,
      totalReceipts: myCollections.length,
      closingBalance: cashOnlyCollection,
      pendingCashInHand: cashOnlyCollection,
    };
  };

  const checkLockStatus = (): RemittanceStatus => {
    if (isDemoMode) {
      return {
        agentId: agentId || 'agt_2',
        collect_Pigmi: 1,
        is_pending: 0,
        status: 'ALLOWED',
        message: 'डेमो मोड सक्रिय — वसुलीसाठी एजंट अधिकृत आहे.',
        previousDaysCollectionDetails: []
      };
    }
    if (serverLockStatus) {
      return serverLockStatus;
    }

    return {
      agentId,
      collect_Pigmi: 1,
      is_pending: 0,
      status: 'ALLOWED',
      message: 'कमिशन व पिग्मी कलेक्शनसाठी एजंट अधिकृत आहे.',
      previousDaysCollectionDetails: []
    };
  };

  const createCustomer = async (data: Partial<AgentCustomerRequest>): Promise<any> => {
    if (isDemoMode) {
      const fName = (data.firstName || '').trim() || 'नवीन ग्राहक';
      const mName = (data.middleName || '').trim();
      const lName = (data.lastName || '').trim();
      const fullName = [fName, mName, lName && lName !== fName ? lName : ''].filter(Boolean).join(' ').trim();
      const nextNum = 700 + accounts.length + 1;
      const newCustId = 100 + accounts.length + 1;
      const newCif = `CIF0${newCustId}`;
      const newAccNo = `00130100000${nextNum}`;
      const dailyAmt = Number(data.dailyDepositAmount) > 0 ? Number(data.dailyDepositAmount) : 100;
      const phone = (data.mobileNo || '').trim() || '9800000000';
      const address = (data.address || '').trim() || 'कोल्हापूर';
      const todayIso = new Date().toISOString().split('T')[0];

      const newPigmyAccount: PigmiAccount = {
        id: `acc_${nextNum}`,
        customerId: newCustId,
        accountNumber: newAccNo,
        cifNo: newCif,
        oldAccountNo: (data.oldAccountNo || '').trim() || String(20150 + accounts.length),
        customerName: fullName,
        customerPhone: phone,
        customerAddress: address,
        agentId: currentUser.agentId || 'agt_2',
        agentName: currentUser.name || DEMO_USERS.AGENT.name,
        dailyTargetAmount: dailyAmt,
        currentBalance: 0,
        totalCollected: 0,
        startDate: todayIso,
        maturityDate: '2027-12-31',
        interestRatePercentage: 7.5,
        status: 'ACTIVE',
      };

      const newCustomerRow: AgentCustomer = {
        customerId: newCustId,
        cifNo: newCif,
        oldAccountNo: newPigmyAccount.oldAccountNo,
        customerName: fullName,
        mobileNo: phone,
        address,
        totalAccounts: 1,
        totalBalance: 0,
      };

      const newProfile: CustomerDoorstepProfile = {
        customerId: newCustId,
        cifNo: newCif,
        customerName: fullName,
        mobileNo: phone,
        address,
        agentId: 2,
        pigmyAccounts: [
          {
            accountId: nextNum,
            accountNo: newAccNo,
            oldAccountNo: newPigmyAccount.oldAccountNo,
            productType: 'PIGMY',
            productTitle: 'दैनिक ठेव (Pigmy)',
            schemeName: 'दैनंदिन पिग्मी योजना',
            currentBalance: 0,
            targetAmount: dailyAmt,
            isAgentAllowed: true,
            status: 'Active',
          },
        ],
        loanAccounts: [],
        savingAccounts: [],
        rdAccounts: [],
        totalPermittedAccounts: 1,
      };

      setAccounts((prev) => [newPigmyAccount, ...prev]);
      setAgentCustomers((prev) => [newCustomerRow, ...prev]);
      setDemoProfiles((prev) => ({ ...prev, [String(newCustId)]: newProfile }));
      setManagerApprovals((prev) => [
        {
          id: `apr_kyc_live_${Date.now()}`,
          category: 'CUSTOMER_KYC',
          title: fullName,
          subtitle: 'एजंटकडून नवीन ग्राहक व पिग्मी खाते अर्ज',
          amount: dailyAmt,
          requestedBy: `${currentUser.name || DEMO_USERS.AGENT.name} (एजंट)`,
          requestedAt: 'आत्ताच',
          branchId: 1,
          branchName: 'मुख्य शाखा, कोल्हापूर',
          status: 'PENDING',
          details: [
            { label: 'खाते क्र.', value: newAccNo },
            { label: 'मोबाईल क्र.', value: phone },
            { label: 'दैनिक ठेव', value: `₹${dailyAmt} / दिवस` },
            { label: 'पत्ता', value: address },
          ],
        },
        ...prev,
      ]);

      return {
        success: true,
        message: `${fullName} यांचे नवीन पिग्मी खाते (${newAccNo}) डेमो यादीत जोडले!`,
      };
    }
    try {
      const fName = (data.firstName || '').trim();
      let lName = (data.lastName || '').trim();
      if (!lName) {
        lName = fName || 'Customer';
      }

      const response = await apiClient.post('/api/PigmyApp/create-request', {
        firstName: fName,
        middleName: (data.middleName || '').trim(),
        lastName: lName,
        mobileNo: (data.mobileNo || '').trim(),
        dailyDepositAmount: data.dailyDepositAmount || 100.0,
        address: (data.address || '').trim(),
        aadhaarNo: (data.aadhaarNo || '').trim(),
        panNo: (data.panNo || '').trim(),
        nomineeName: (data.nomineeName || '').trim(),
        nomineeRelation: (data.nomineeRelation || '').trim(),
        oldAccountNo: (data.oldAccountNo || '').trim(),
        OldAccountNo: (data.oldAccountNo || '').trim(),
        pigmySchemeID: data.pigmySchemeID || 1,
        branchID: data.branchID || currentUser.branchId || 1
      });
      return response.data;
    } catch (err: any) {
      let errorMsg = 'ग्राहक नोंदणी करताना त्रुटी आली.';
      if (err.response && err.response.data) {
        if (err.response.data.message) {
          errorMsg = err.response.data.message;
        } else if (err.response.data.errors) {
          const errList = Object.values(err.response.data.errors).flat().join('\n');
          errorMsg = errList || JSON.stringify(err.response.data);
        } else {
          errorMsg = `Status: ${err.response.status}\n${JSON.stringify(err.response.data, null, 2)}`;
        }
      } else if (err.message) {
        errorMsg = err.message;
      }
      throw new Error(errorMsg);
    }
  };

  const fetchPigmySchemes = async (): Promise<PigmyScheme[]> => {
    if (isDemoMode) {
      return DEMO_SCHEMES;
    }
    try {
      const response = await apiClient.get('/api/PigmyApp/schemes');
      const data = response.data;
      const parsed = Array.isArray(data) ? data : (data?.value || data?.data || data?.result || data?.schemes || []);
      
      if (!parsed || parsed.length === 0) {
        throw new Error("Empty Array. Raw Response: " + JSON.stringify(data));
      }
      
      return parsed;
    } catch (err: any) {
      console.warn("Failed to fetch schemes.", err.message);
      return [];
    }
  };

  const fetchDropdowns = async (): Promise<DropdownOptions> => {
    try {
      const response = await apiClient.get('/api/AgentCustomerRequests/dropdowns');
      return response.data;
    } catch (err) {
      console.error(err);
      return { genders: [], occupations: [], casteCategories: [], relations: [] };
    }
  };

  const bulkSyncCollections = async (items?: any[]) => {
    if (isDemoMode) {
      return {
        success: true,
        collect_Pigmi: 1,
        message: 'सर्व डेमो पावत्या आधीच सिंक आहेत!',
        savedCount: 0,
      };
    }
    try {
      const pendingRaw = await AsyncStorage.getItem('PENDING_COLLECTIONS');
      const rawQueue: CollectionRecord[] = pendingRaw ? JSON.parse(pendingRaw) : [];
      
      // Deduplicate queue
      const seen = new Set<string>();
      const pendingQueue: CollectionRecord[] = [];
      for (const item of rawQueue) {
        const key = item.syncReferenceId || item.receiptNo || item.id;
        if (!seen.has(key)) {
          seen.add(key);
          pendingQueue.push(item);
        }
      }

      if (pendingQueue.length === 0) {
        return { success: true, message: 'All collections are already synced.' };
      }

      const rawAgentId = parsePositiveId(currentUser?.agentId || agentId || (await AsyncStorage.getItem('AGENT_ID')));
      if (!rawAgentId) {
        return { success: false, message: 'एजंट आयडी उपलब्ध नाही. कृपया पुन्हा लॉगिन करा.' };
      }
      const syncedIds: string[] = [];
      const failedMap: { [id: string]: string } = {};
      const updatedReceiptMap: { [id: string]: { receiptNo?: string; newBalance?: number } } = {};

      let lastErrorMsg = '';
      const pigmyItems = pendingQueue.filter(item => !item.productType || item.productType === 'PIGMY');
      const nonPigmyItems = pendingQueue.filter(item => item.productType && item.productType !== 'PIGMY');
      const individualItems: CollectionRecord[] = [...nonPigmyItems];

      // 1. Bulk sync PIGMY items only (preserving original collectionTimestamp)
      if (pigmyItems.length > 0) {
        try {
          const validPigmyPairs = pigmyItems
            .map(item => ({ item, pigmyAccountId: parsePositiveId(item.accountId) }))
            .filter((x): x is { item: CollectionRecord; pigmyAccountId: number } => x.pigmyAccountId !== null);
          if (validPigmyPairs.length > 0) {
            const apiItems = validPigmyPairs.map(({ item, pigmyAccountId }) => {
              const matchedAcc = accounts.find(a => a.id === item.accountId || a.accountNumber === item.accountNumber);
              return {
                pigmyAccountId,
                accountNo: item.accountNumber || matchedAcc?.accountNumber || '',
                oldAccountNo: item.oldAccountNo || matchedAcc?.oldAccountNo || '',
                collectionAmount: item.amount,
                collectionDate: item.collectionTimestamp || new Date().toISOString(),
                receiptNo: item.receiptNo,
                transactionId: item.transactionId
              };
            });

            await apiClient.post('/api/PigmyApp/BulkCollection', {
              agentId: rawAgentId,
              items: apiItems
            });
            validPigmyPairs.forEach(({ item }) => syncedIds.push(item.id));
          }
        } catch (bulkErr: any) {
          const bMsg = bulkErr?.response?.data?.message || bulkErr?.response?.data || bulkErr?.message;
          if (bMsg) lastErrorMsg = typeof bMsg === 'string' ? bMsg : (bMsg.message || JSON.stringify(bMsg));
          console.warn('Bulk endpoint failed, falling back to individual sync:', bulkErr?.message);
          individualItems.push(...pigmyItems);
        }
      }

      // 2. Sync remaining (non-Pigmy + failed Pigmy fallback) items individually with original collectionDate & offlineSync=true
      if (individualItems.length > 0) {
        for (const item of individualItems) {
          try {
            const rawAccountId = parsePositiveId(item.accountId);
            if (!rawAccountId) {
              lastErrorMsg = `अवैध खाते क्रमांक (${item.accountNumber || item.accountId})`;
              continue;
            }
            const originalIsoDate = item.collectionTimestamp || new Date().toISOString();
            const uuid = item.syncReferenceId || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
              const r = (Math.random() * 16) | 0;
              const v = c === 'x' ? r : (r & 0x3) | 0x8;
              return v.toString(16);
            });

            let res: any = null;
            if (item.productType === 'LOAN') {
              res = await apiClient.post('/api/PigmyApp/collect-loan-emi', {
                agentId: rawAgentId,
                loanAccountId: rawAccountId,
                amount: item.amount,
                paymentMode: item.paymentMode,
                syncReferenceId: uuid,
                receiptNo: item.receiptNo,
                collectionDate: originalIsoDate,
                offlineSync: true,
                remarks: item.remarks || item.notes || 'हप्ता वसुली'
              });
            } else if (item.productType === 'SAVING') {
              res = await apiClient.post('/api/PigmyApp/collect-saving', {
                agentId: rawAgentId,
                savingAccountId: rawAccountId,
                amount: item.amount,
                paymentMode: item.paymentMode,
                syncReferenceId: uuid,
                receiptNo: item.receiptNo,
                collectionDate: originalIsoDate,
                offlineSync: true,
                remarks: item.remarks || item.notes || 'बचत ठेव'
              });
            } else if (item.productType === 'RD') {
              res = await apiClient.post('/api/PigmyApp/collect-rd', {
                agentId: rawAgentId,
                rdAccountId: rawAccountId,
                amount: item.amount,
                paymentMode: item.paymentMode,
                syncReferenceId: uuid,
                receiptNo: item.receiptNo,
                collectionDate: originalIsoDate,
                offlineSync: true,
                remarks: item.remarks || item.notes || 'आरडी हप्ता'
              });
            } else {
              // PIGMY individual offline sync via /api/collections (supports offlineSync + timestamp)
              res = await apiClient.post('/api/collections', {
                accountId: rawAccountId,
                pigmyAccountId: rawAccountId,
                accountNo: item.accountNumber,
                oldAccountNo: item.oldAccountNo || '',
                amount: item.amount,
                timestamp: originalIsoDate,
                collectionDate: originalIsoDate,
                transactionId: item.transactionId,
                syncReferenceId: uuid,
                receiptNo: item.receiptNo,
                offlineSync: true,
                agentId: rawAgentId,
                paymentMode: item.paymentMode
              });
            }

            syncedIds.push(item.id);
            if (res?.data) {
              updatedReceiptMap[item.id] = {
                receiptNo: res.data.receiptNo || res.data.voucherNo,
                newBalance: res.data.newBalance ?? res.data.currentBalance
              };
            }
          } catch (singleErr: any) {
            const status = singleErr?.response?.status;
            const sMsg = singleErr?.response?.data?.message || singleErr?.response?.data || singleErr?.message;
            const cleanMsg = sMsg ? (typeof sMsg === 'string' ? sMsg : (sMsg.message || JSON.stringify(sMsg))) : 'सिंक अयशस्वी';
            if (cleanMsg) lastErrorMsg = cleanMsg;
            // Isolate permanent 4xx rejections (except 401/403/408/429) so they don't poison the offline queue
            if (status && status >= 400 && status < 500 && status !== 401 && status !== 403 && status !== 408 && status !== 429) {
              failedMap[item.id] = cleanMsg;
            }
            console.warn('Failed to sync item individually:', item.id, singleErr?.message);
          }
        }
      }

      const failedIds = Object.keys(failedMap);

      // Update state for all successfully synced and permanently failed items
      if (syncedIds.length > 0 || failedIds.length > 0) {
        setCollections(prev => prev.map(c => {
          if (syncedIds.includes(c.id)) {
            const updates = updatedReceiptMap[c.id] || {};
            return {
              ...c,
              syncStatus: 'SYNCED',
              syncError: undefined,
              ...(updates.receiptNo ? { receiptNo: updates.receiptNo } : {}),
              ...(updates.newBalance !== undefined ? { newBalance: updates.newBalance } : {})
            };
          }
          if (failedMap[c.id]) {
            return {
              ...c,
              syncStatus: 'SYNC_FAILED',
              syncError: failedMap[c.id],
            };
          }
          return c;
        }));

        // Remove synced & permanently failed items from PENDING_COLLECTIONS
        const remainingQueue = pendingQueue.filter(p => !syncedIds.includes(p.id) && !failedMap[p.id]);
        if (remainingQueue.length > 0) {
          await AsyncStorage.setItem('PENDING_COLLECTIONS', JSON.stringify(remainingQueue));
        } else {
          await AsyncStorage.removeItem('PENDING_COLLECTIONS');
        }

        // Persist permanently failed items separately for user review (Retry / Discard)
        if (failedIds.length > 0) {
          const prevFailedRaw = await AsyncStorage.getItem('FAILED_COLLECTIONS').catch(() => null);
          const prevFailed: CollectionRecord[] = prevFailedRaw ? JSON.parse(prevFailedRaw) : [];
          const newlyFailed = pendingQueue
            .filter(p => Boolean(failedMap[p.id]))
            .map(p => ({ ...p, syncStatus: 'SYNC_FAILED' as const, syncError: failedMap[p.id] }));
          const mergedFailed = [
            ...newlyFailed,
            ...prevFailed.filter(pf => !failedMap[pf.id]),
          ];
          await AsyncStorage.setItem('FAILED_COLLECTIONS', JSON.stringify(mergedFailed)).catch(() => {});
        }

        fetchDashboardSummary(rawAgentId).catch(() => {});
        fetchLockStatus(rawAgentId).catch(() => {});
      }

      if (syncedIds.length === 0 && failedIds.length === 0 && pendingQueue.length > 0) {
        throw new Error(lastErrorMsg || 'सिंक अयशस्वी झाले. सर्व्हरशी संपर्क होऊ शकला नाही किंवा लॉक लागला आहे.');
      }

      return {
        success: syncedIds.length > 0,
        collect_Pigmi: 1,
        message:
          failedIds.length > 0
            ? `${syncedIds.length} पावत्या सिंक झाल्या, ${failedIds.length} पावत्या सर्व्हरने नाकारल्या (तपासा).`
            : `${syncedIds.length} पैकी ${syncedIds.length} पावत्या यशस्वीरीत्या सिंक झाल्या!`,
        savedCount: syncedIds.length,
        failedCount: failedIds.length,
      };

    } catch (err: any) {
      console.error('Error during bulk sync:', err);
      let errorMsg = err.message || 'API Error occurred during bulk sync';
      if (err.response && err.response.data) {
        if (typeof err.response.data === 'string') {
          errorMsg = err.response.data;
        } else if (err.response.data.message) {
          errorMsg = err.response.data.message;
        }
      }
      throw new Error(errorMsg);
    }
  };

  const retryFailedCollection = async (recordId: string) => {
    const failedRaw = await AsyncStorage.getItem('FAILED_COLLECTIONS').catch(() => null);
    const failedList: CollectionRecord[] = failedRaw ? JSON.parse(failedRaw) : [];
    const target =
      failedList.find((c) => c.id === recordId) ||
      collections.find((c) => c.id === recordId && c.syncStatus === 'SYNC_FAILED');
    if (!target) {
      throw new Error('पावती आढळली नाही.');
    }

    const updatedFailed = failedList.filter((c) => c.id !== recordId);
    if (updatedFailed.length > 0) {
      await AsyncStorage.setItem('FAILED_COLLECTIONS', JSON.stringify(updatedFailed));
    } else {
      await AsyncStorage.removeItem('FAILED_COLLECTIONS');
    }

    const pendingRaw = await AsyncStorage.getItem('PENDING_COLLECTIONS').catch(() => null);
    const pendingList: CollectionRecord[] = pendingRaw ? JSON.parse(pendingRaw) : [];
    const requeued: CollectionRecord = { ...target, syncStatus: 'SYNC_PENDING', syncError: undefined };
    const nextPending = [requeued, ...pendingList.filter((c) => c.id !== recordId)];
    await AsyncStorage.setItem('PENDING_COLLECTIONS', JSON.stringify(nextPending));

    setCollections((prev) =>
      prev.map((c) => (c.id === recordId ? requeued : c))
    );

    return bulkSyncCollections();
  };

  const discardFailedCollection = async (recordId: string) => {
    const failedRaw = await AsyncStorage.getItem('FAILED_COLLECTIONS').catch(() => null);
    if (failedRaw) {
      const failedList: CollectionRecord[] = JSON.parse(failedRaw);
      const remaining = failedList.filter((c) => c.id !== recordId);
      if (remaining.length > 0) {
        await AsyncStorage.setItem('FAILED_COLLECTIONS', JSON.stringify(remaining));
      } else {
        await AsyncStorage.removeItem('FAILED_COLLECTIONS');
      }
    }
    setCollections((prev) => prev.filter((c) => c.id !== recordId));
  };

  const getPassbookStatement = (accountId: string, fromDate?: string, toDate?: string): PassbookStatement => {
    const acc = accounts.find(a => a.id === accountId) || accounts[0];
    const todayIso = new Date().toISOString().split('T')[0];
    if (!acc) {
      return {
        pigmyAccountId: accountId,
        accountNo: '',
        memberName: '',
        agentName: currentUser.name || '',
        openingDate: todayIso,
        fromDate: fromDate || todayIso,
        toDate: toDate || todayIso,
        openingBalance: 0,
        totalCredit: 0,
        closingBalance: 0,
        currentTotalBalance: 0,
        transactions: [],
      };
    }
    const accCollections = collections.filter(c => c.accountId === accountId);
    
    let runningBalance = 0;
    const transactions: PassbookTransaction[] = accCollections.map(c => {
      runningBalance += c.amount;
      return {
        collectionId: c.id,
        date: c.timestamp,
        receiptNo: c.receiptNo,
        creditAmount: c.amount,
        runningBalance,
        source: 'APP'
      };
    });

    return {
      pigmyAccountId: acc.id,
      accountNo: acc.accountNumber,
      memberName: acc.customerName,
      agentName: acc.agentName,
      openingDate: acc.startDate,
      fromDate: fromDate || acc.startDate,
      toDate: toDate || new Date().toISOString().split('T')[0],
      openingBalance: 0,
      totalCredit: acc.totalCollected,
      closingBalance: acc.currentBalance,
      currentTotalBalance: acc.currentBalance,
      transactions
    };
  };

  const getCollectionReport = (fromDate: string, toDate: string): CollectionReport => {
    const myCollections = collections.filter(c => c.agentId === agentId);
    const amount = myCollections.reduce((sum, c) => sum + c.amount, 0);
    const uniqueAccs = new Set(myCollections.map(c => c.accountId)).size;

    const reportItems: CollectionReportItem[] = myCollections.map(c => ({
      collectionId: c.id,
      receiptNo: c.receiptNo,
      date: c.timestamp,
      pigmyAccountId: c.accountId,
      accountNo: c.accountNumber,
      memberName: c.customerName,
      amount: c.amount,
      source: 'APP'
    }));

    return {
      agentId,
      fromDate,
      toDate,
      totalCollectedAmount: amount,
      totalReceiptsCount: myCollections.length,
      uniqueAccountsCount: uniqueAccs,
      collections: reportItems
    };
  };

    const getCommissionReport = (fromDate: string, toDate: string): CommissionReport => {
    const report = getCollectionReport(fromDate, toDate);
    return {
      agentId,
      fromDate,
      toDate,
      totalCollectedAmount: report.totalCollectedAmount,
      commissionRate: 0,
      rateType: 'PERCENTAGE',
      calculatedCommission: 0,
      paidCommission: 0,
      pendingCommission: 0,
      paidVouchersCount: 0
    };
  };

  const fetchPassbookStatement = async (
    accountId: string,
    fromDate?: string,
    toDate?: string
  ): Promise<PassbookStatement> => {
    const rawAccId = String(accountId).replace('acc_', '');
    if (isDemoMode) {
      const acc =
        accounts.find((a) => a.id === accountId || a.id === `acc_${rawAccId}`) || accounts[0];
      const pbEntry = demoPassbooks[`PIGMY_${rawAccId}`];
      if (pbEntry && acc) {
        return {
          pigmyAccountId: rawAccId,
          accountNo: acc.accountNumber,
          memberName: acc.customerName,
          agentName: acc.agentName || currentUser.name,
          openingDate: acc.startDate,
          fromDate: fromDate || acc.startDate,
          toDate: toDate || new Date().toISOString().split('T')[0],
          openingBalance: 0,
          totalCredit: acc.totalCollected,
          closingBalance: pbEntry.currentBalance,
          currentTotalBalance: pbEntry.currentBalance,
          transactions: pbEntry.transactions.map((t) => ({
            collectionId: t.id,
            date: t.date,
            receiptNo: t.reference || t.narration,
            creditAmount: t.crAmount,
            runningBalance: t.balance,
            source: 'APP' as const,
          })),
        };
      }
      return getPassbookStatement(accountId, fromDate, toDate);
    }
    try {
      const res = await apiClient.get(`/api/reports/passbook/${rawAccId}`, {
        params: {
          ...(fromDate ? { fromDate } : {}),
          ...(toDate ? { toDate } : {}),
        },
      });
      const d = res.data || {};
      const serverTxs: PassbookTransaction[] = Array.isArray(d.transactions)
        ? d.transactions.map((t: any) => ({
            collectionId: t.transactionId || t.collectionId || t.referenceId || String(Math.random()),
            date: t.date || t.transactionDate || '',
            receiptNo: t.referenceId || t.receiptNo || t.narration || '-',
            creditAmount: Number(t.crAmount ?? t.creditAmount ?? 0),
            runningBalance: Number(t.balance ?? t.runningBalance ?? 0),
            source: 'APP',
          }))
        : [];

      // Overlay any unsynced offline receipts for this account
      const pendingLocal = collections.filter(
        c =>
          c.syncStatus === 'SYNC_PENDING' &&
          (String(c.accountId) === String(accountId) || String(c.accountId).replace('acc_', '') === rawAccId)
      );
      let running = Number(d.closingBalance ?? d.currentBalance ?? 0);
      const pendingTxs: PassbookTransaction[] = pendingLocal.map(c => {
        running += c.amount;
        return {
          collectionId: c.id,
          date: c.timestamp,
          receiptNo: `${c.receiptNo} (Pending Sync)`,
          creditAmount: c.amount,
          runningBalance: running,
          source: 'APP',
        };
      });

      const pendingTotal = pendingLocal.reduce((sum, c) => sum + c.amount, 0);
      return {
        pigmyAccountId: d.pigmyAccountId ?? rawAccId,
        accountNo: d.accountNo || '',
        memberName: d.memberName || '',
        agentName: d.agentName || currentUser.name || '',
        openingDate: d.openingDate || '',
        fromDate: d.fromDate || fromDate || '',
        toDate: d.toDate || toDate || new Date().toISOString().split('T')[0],
        openingBalance: Number(d.openingBalance ?? 0),
        totalCredit: Number(d.totalCredit ?? 0) + pendingTotal,
        closingBalance: Number(d.closingBalance ?? 0) + pendingTotal,
        currentTotalBalance: Number(d.currentBalance ?? d.currentTotalBalance ?? 0) + pendingTotal,
        transactions: [...pendingTxs, ...serverTxs],
      };
    } catch (err: any) {
      console.warn('Passbook API failed, falling back to local cache:', err?.message);
      return getPassbookStatement(accountId, fromDate, toDate);
    }
  };

  const fetchCollectionReport = async (fromDate?: string, toDate?: string): Promise<CollectionReport> => {
    const todayIso = new Date().toISOString().split('T')[0];
    const effectiveFrom = fromDate || todayIso;
    const effectiveTo = toDate || todayIso;
    if (isDemoMode) {
      return getCollectionReport(effectiveFrom, effectiveTo);
    }
    try {
      const res = await apiClient.get('/api/reports/collections', {
        params: { fromDate: effectiveFrom, toDate: effectiveTo },
      });
      const d = res.data || {};
      const items: CollectionReportItem[] = Array.isArray(d.collections)
        ? d.collections.map((c: any) => ({
            collectionId: c.collectionId || c.id || String(Math.random()),
            receiptNo: c.receiptNo || '',
            date: c.date || c.collectionDate || '',
            pigmyAccountId: c.pigmyAccountId || c.accountId || '',
            accountNo: c.accountNo || '',
            memberName: c.memberName || c.customerName || '',
            amount: Number(c.amount ?? 0),
            source: c.source === 'MANUAL' ? 'MANUAL' : 'APP',
          }))
        : [];
      return {
        agentId: d.agentId ?? agentId,
        fromDate: d.fromDate || effectiveFrom,
        toDate: d.toDate || effectiveTo,
        totalCollectedAmount: Number(d.totalCollectedAmount ?? 0),
        totalReceiptsCount: Number(d.totalReceipts ?? items.length),
        uniqueAccountsCount: new Set(items.map(i => String(i.pigmyAccountId))).size,
        collections: items,
      };
    } catch (err: any) {
      console.warn('Collection report API failed, falling back to local collections:', err?.message);
      return getCollectionReport(effectiveFrom, effectiveTo);
    }
  };

  const fetchCommissionReport = async (fromDate?: string, toDate?: string): Promise<CommissionReport> => {
    const todayIso = new Date().toISOString().split('T')[0];
    const effectiveFrom = fromDate || todayIso;
    const effectiveTo = toDate || todayIso;
    if (isDemoMode) {
      const baseMonthly = 68500;
      const liveSum = collections.reduce((s, c) => s + c.amount, 0);
      const totalCollected = baseMonthly + liveSum;
      const rate = 3;
      const calculated = Math.round((totalCollected * rate) / 100);
      const paid = Math.round(calculated * 0.4);
      return {
        agentId: agentId || 'agt_2',
        fromDate: effectiveFrom,
        toDate: effectiveTo,
        totalCollectedAmount: totalCollected,
        commissionRate: rate,
        rateType: 'PERCENTAGE',
        calculatedCommission: calculated,
        paidCommission: paid,
        pendingCommission: Math.max(0, calculated - paid),
        paidVouchersCount: 2,
      };
    }
    try {
      const res = await apiClient.get('/api/reports/commission', {
        params: { fromDate: effectiveFrom, toDate: effectiveTo },
      });
      const d = res.data || {};
      return {
        agentId: d.agentId ?? agentId,
        fromDate: d.fromDate || effectiveFrom,
        toDate: d.toDate || effectiveTo,
        totalCollectedAmount: Number(d.totalCollectedAmount ?? 0),
        commissionRate: Number(d.commissionRate ?? 0),
        rateType: d.rateType === 'FLAT' ? 'FLAT' : 'PERCENTAGE',
        calculatedCommission: Number(d.calculatedCommission ?? 0),
        paidCommission: Number(d.paidCommission ?? 0),
        pendingCommission: Number(d.pendingCommission ?? 0),
        paidVouchersCount: Number(d.paidVouchersCount ?? 0),
      };
    } catch (err: any) {
      console.warn('Commission report API failed, falling back cleanly:', err?.message);
      return getCommissionReport(effectiveFrom, effectiveTo);
    }
  };

  const fetchPigmyBookReport = async (
    filter: 'TODAY' | 'LAST_7_DAYS' | 'THIS_MONTH' | 'LAST_MONTH'
  ): Promise<{ totalCollection: number; dailyRecords: { date: string; customers: number; amount: number }[] }> => {
    if (isDemoMode) {
      const todaySum = collections.reduce((s, c) => s + c.amount, 0);
      const todayCusts = new Set(collections.map((c) => String(c.accountId))).size;
      const fmtDay = (offsetDays: number) => {
        const d = new Date();
        d.setDate(d.getDate() - offsetDays);
        return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
      };
      if (filter === 'TODAY') {
        return {
          totalCollection: todaySum,
          dailyRecords: [{ date: fmtDay(0), customers: todayCusts, amount: todaySum }],
        };
      }
      if (filter === 'LAST_7_DAYS') {
        const records = [
          { date: fmtDay(0), customers: todayCusts, amount: todaySum },
          { date: fmtDay(1), customers: 6, amount: 3500 },
          { date: fmtDay(2), customers: 5, amount: 2800 },
          { date: fmtDay(3), customers: 6, amount: 4100 },
          { date: fmtDay(4), customers: 4, amount: 2200 },
          { date: fmtDay(5), customers: 6, amount: 3600 },
          { date: fmtDay(6), customers: 5, amount: 3100 },
        ];
        return {
          totalCollection: records.reduce((s, r) => s + r.amount, 0),
          dailyRecords: records,
        };
      }
      if (filter === 'THIS_MONTH') {
        const records = [
          { date: fmtDay(0), customers: todayCusts, amount: todaySum },
          { date: fmtDay(1), customers: 6, amount: 3500 },
          { date: fmtDay(2), customers: 5, amount: 2800 },
          { date: fmtDay(3), customers: 6, amount: 4100 },
          { date: fmtDay(7), customers: 6, amount: 3900 },
          { date: fmtDay(10), customers: 5, amount: 3200 },
        ];
        return {
          totalCollection: records.reduce((s, r) => s + r.amount, 0),
          dailyRecords: records,
        };
      }
      const lastMonthRecords = [
        { date: '25/10', customers: 6, amount: 4200 },
        { date: '20/10', customers: 6, amount: 3800 },
        { date: '15/10', customers: 5, amount: 3400 },
        { date: '10/10', customers: 6, amount: 4000 },
        { date: '05/10', customers: 5, amount: 3100 },
      ];
      return {
        totalCollection: lastMonthRecords.reduce((s, r) => s + r.amount, 0),
        dailyRecords: lastMonthRecords,
      };
    }
    const res = await apiClient.get('/api/reports/pigmy-book', {
      params: { filter },
    });
    const d = res.data || {};
    const dailyRecords = Array.isArray(d.dailyRecords)
      ? d.dailyRecords.map((r: any) => ({
          date: r.date || '',
          customers: Number(r.customers ?? 0),
          amount: Number(r.amount ?? 0),
        }))
      : [];
    return {
      totalCollection: Number(d.totalCollection ?? 0),
      dailyRecords,
    };
  };

  const fetchAdminSummary = async () => {
    if (isDemoMode) {
      const totalBalance = accounts.reduce((sum, a) => sum + Number(a.currentBalance || 0), 0);
      const otherAgentsToday = agents
        .filter((a) => a.id !== 'agt_2')
        .reduce((sum, a) => sum + Number(a.todayCollectedAmount || 0), 0);
      const demoAgentToday = collections.reduce((sum, c) => sum + Number(c.amount || 0), 0);
      return {
        totalBalance,
        todaysCollection: otherAgentsToday + demoAgentToday,
        todaysReceiptsCount: collections.length + 28,
        activeAccountsCount: accounts.length + 64,
        activeAgentsCount: agents.length,
      };
    }
    const res = await apiClient.get('/api/Dashboard/mobile-admin-summary');
    const d = res.data || {};

    if (Array.isArray(d.agents)) {
      const mappedAgents: AgentSummary[] = d.agents.map((a: any) => ({
        id: a.id || `agt_${a.agentId ?? a.pigmyAgentID ?? ''}`,
        name: a.name || a.agentName || 'Agent',
        phone: a.phone || a.mobileNo || '',
        assignedCustomersCount: Number(a.assignedCustomersCount ?? 0),
        todayTargetAmount: Number(a.todayTargetAmount ?? 0),
        todayCollectedAmount: Number(a.todayCollectedAmount ?? 0),
        pendingCustomersCount: Number(a.pendingCustomersCount ?? 0),
        status: a.status === 'ACTIVE' ? 'ACTIVE' : a.status === 'ON_FIELD' ? 'ON_FIELD' : 'OFFLINE',
      }));
      setAgents(mappedAgents);
    }

    if (Array.isArray(d.recentCollections)) {
      const mappedCols: CollectionRecord[] = d.recentCollections.map((c: any, idx: number) => ({
        id: `adm_col_${c.receiptNo || idx}`,
        transactionId: c.receiptNo || `txn_${idx}`,
        receiptNo: c.receiptNo || '',
        accountId: c.accountNumber || '',
        accountNumber: c.accountNumber || '',
        customerName: c.customerName || '',
        agentId: c.agentName || '',
        agentName: c.agentName || '',
        amount: Number(c.amount ?? 0),
        productType: 'PIGMY',
        paymentMode: (c.paymentMode === 'UPI' || c.paymentMode === 'BANK_TRANSFER' ? c.paymentMode : 'CASH'),
        timestamp: c.timestamp ? new Date(c.timestamp).toLocaleString('en-IN') : '',
        collectionTimestamp: c.timestamp,
        status: 'VERIFIED',
        syncStatus: 'SYNCED',
      }));
      setCollections(mappedCols);
    }

    return {
      totalBalance: Number(d.totalBalance ?? 0),
      todaysCollection: Number(d.todaysCollection ?? 0),
      todaysReceiptsCount: Number(d.todaysReceiptsCount ?? 0),
      activeAccountsCount: Number(d.activeAccountsCount ?? 0),
      activeAgentsCount: Number(d.activeAgentsCount ?? 0),
    };
  };

  const fetchManagerCommandData = async (branchId: ManagerBranchId = 'ALL'): Promise<ManagerCommandPayload> => {
    const todayDisplay = (() => {
      const n = new Date();
      return `${String(n.getDate()).padStart(2, '0')}/${String(n.getMonth() + 1).padStart(2, '0')}/${n.getFullYear()}`;
    })();

    if (isDemoMode) {
      const selectedBranchObj =
        DEMO_BRANCHES.find((b) => b.id === branchId) || DEMO_BRANCHES[0];
      const matchingSeeds =
        branchId === 'ALL'
          ? DEMO_BRANCH_SEEDS
          : DEMO_BRANCH_SEEDS.filter((s) => s.branchId === branchId);

      const filteredApprovals =
        branchId === 'ALL'
          ? managerApprovals
          : managerApprovals.filter((a) => a.branchId === branchId);

      const filteredAgents =
        branchId === 'ALL'
          ? managerAgents
          : managerAgents.filter((a) => a.branchId === branchId);

      const filteredOverdue =
        branchId === 'ALL'
          ? DEMO_OVERDUE_LOANS
          : DEMO_OVERDUE_LOANS.filter((o) => o.branchId === branchId);

      const filteredMaturities =
        branchId === 'ALL'
          ? DEMO_MATURITY_ITEMS
          : DEMO_MATURITY_ITEMS.filter((m) => m.branchId === branchId);

      // Include live demo collections added beyond initial 4 demo entries into Branch 1 totals
      const extraCollections = collections.filter((c) => !c.id.startsWith('demo_rec_'));
      const includeBranch1Delta = branchId === 'ALL' || branchId === 1;
      const extraPigmy = includeBranch1Delta
        ? extraCollections.filter((c) => !c.productType || c.productType === 'PIGMY').reduce((s, c) => s + c.amount, 0)
        : 0;
      const extraSaving = includeBranch1Delta
        ? extraCollections.filter((c) => c.productType === 'SAVING').reduce((s, c) => s + c.amount, 0)
        : 0;
      const extraRd = includeBranch1Delta
        ? extraCollections.filter((c) => c.productType === 'RD').reduce((s, c) => s + c.amount, 0)
        : 0;
      const extraLoanPrincipal = includeBranch1Delta
        ? extraCollections.filter((c) => c.productType === 'LOAN').reduce((s, c) => s + (c.principalCollected ?? c.amount), 0)
        : 0;

      const sumField = (fn: (s: (typeof DEMO_BRANCH_SEEDS)[number]) => number) =>
        matchingSeeds.reduce((acc, s) => acc + fn(s), 0);

      const fdBalance = sumField((s) => s.fdBalance);
      const savingBalance = sumField((s) => s.savingBalance) + extraSaving;
      const pigmyBalance = sumField((s) => s.pigmyBalance) + extraPigmy;
      const rdBalance = sumField((s) => s.rdBalance) + extraRd;
      const totalDeposits = fdBalance + savingBalance + pigmyBalance + rdBalance;

      const loanOutstanding = Math.max(0, sumField((s) => s.loanOutstanding) - extraLoanPrincipal);
      const loanOverdue = sumField((s) => s.loanOverdue);
      const cdRatioPercent = totalDeposits > 0 ? Math.round((loanOutstanding / totalDeposits) * 1000) / 10 : 0;
      const avgNpa =
        matchingSeeds.length > 0
          ? Math.round((sumField((s) => s.npaPercent) / matchingSeeds.length) * 100) / 100
          : 0;

      const todayCashCollection = filteredAgents.reduce((s, a) => s + a.todayCashAmount, 0);
      const todayUpiCollection = filteredAgents.reduce((s, a) => s + a.todayUpiAmount, 0);
      const remittedCash = matchingSeeds.reduce(
        (s, b) => s + (managerRemittedCashByBranch[b.branchId] || 0),
        0
      );
      const openingCash = sumField((s) => s.openingCash);
      const counterCashDeposits = matchingSeeds.length * 95000;
      const todayReceipts = counterCashDeposits + todayCashCollection + todayUpiCollection + remittedCash;
      const todayPayments = sumField((s) => s.todayPayments);
      const branchCashInHand = Math.max(0, openingCash + counterCashDeposits + remittedCash - todayPayments);

      const pendingVouchersCount = filteredApprovals.filter(
        (a) => a.category === 'VOUCHER' && a.status === 'PENDING'
      ).length;
      const pendingAgentCashTotal = filteredAgents.reduce((s, a) => s + a.cashInHand, 0);
      const lockedAgentsCount = filteredAgents.filter((a) => a.isLocked).length;
      const maturedUnclosedCount = filteredMaturities.filter((m) => m.bucket === 'MATURED_UNCLOSED').length;

      const eodChecklist: ManagerEodChecklistItem[] = [
        {
          id: 'eod_vouchers',
          label: 'व्हाउचर पोस्टिंग (Maker-Checker)',
          status: pendingVouchersCount === 0 ? 'OK' : 'WARNING',
          detail:
            pendingVouchersCount === 0
              ? 'सर्व व्हाउचर्स तपासले व पोस्ट केले आहेत'
              : `${pendingVouchersCount} उच्च-रकमेचे व्हाउचर मंजुरीच्या प्रतीक्षेत`,
        },
        {
          id: 'eod_agent_cash',
          label: 'एजंट रोख जमा (Remittance)',
          status: pendingAgentCashTotal === 0 && lockedAgentsCount === 0 ? 'OK' : 'WARNING',
          detail:
            pendingAgentCashTotal === 0
              ? 'सर्व एजंटकडील रोख शाखेत जमा झाली आहे'
              : `₹${pendingAgentCashTotal.toLocaleString('en-IN')} रोख फिल्डवर प्रलंबित${lockedAgentsCount > 0 ? ` (${lockedAgentsCount} लॉक)` : ''}`,
        },
        {
          id: 'eod_cash_tally',
          label: 'शाखा रोख ताळेबंद (Cash Tally)',
          status: 'OK',
          detail: `अखेरची रोख ₹${branchCashInHand.toLocaleString('en-IN')} अचूक जुळली`,
        },
        {
          id: 'eod_fd_matured',
          label: 'मॅच्युअर अनक्लोज्ड FD खाती',
          status: maturedUnclosedCount === 0 ? 'OK' : 'WARNING',
          detail:
            maturedUnclosedCount === 0
              ? 'कोणतीही मुदतबाह्य FD प्रलंबित नाही'
              : `${maturedUnclosedCount} FD मुदत पूर्ण होऊनही नूतनीकरण/बंद बाकी`,
        },
      ];

      return {
        branches: DEMO_BRANCHES,
        portfolio: {
          branchId,
          branchName: selectedBranchObj.name,
          businessDate: selectedBranchObj.businessDate || todayDisplay,
          eodStatus:
            pendingVouchersCount === 0 && pendingAgentCashTotal === 0
              ? 'OPEN'
              : selectedBranchObj.eodStatus,
          totalDeposits,
          totalLoanOutstanding: loanOutstanding,
          totalLoanOverdue: loanOverdue,
          npaPercent: avgNpa,
          cdRatioPercent,
          branchCashInHand,
          openingCash,
          todayReceipts,
          todayPayments,
          todayCashCollection,
          todayUpiCollection,
          todaysReceiptsCount: collections.length + matchingSeeds.length * 14,
          totalMembers: sumField((s) => s.totalMembers),
          fd: {
            activeAccounts: sumField((s) => s.fdAccounts),
            totalBalance: fdBalance,
            extraLabel: 'मॅच्युअर बाकी',
            extraValue: `${sumField((s) => s.fdMaturedUnclosed)} खाती`,
          },
          saving: {
            activeAccounts: sumField((s) => s.savingAccounts),
            totalBalance: savingBalance,
          },
          pigmy: {
            activeAccounts: sumField((s) => s.pigmyAccounts) + Math.max(0, accounts.length - DEMO_PIGMI_ACCOUNTS.length),
            totalBalance: pigmyBalance,
            extraLabel: 'आज संकलन',
            extraValue: `₹${(todayCashCollection + todayUpiCollection).toLocaleString('en-IN')}`,
          },
          rd: {
            activeAccounts: sumField((s) => s.rdAccounts),
            totalBalance: rdBalance,
          },
          loan: {
            activeAccounts: sumField((s) => s.loanAccounts),
            totalBalance: loanOutstanding,
            extraLabel: 'थकबाकी',
            extraValue: `₹${loanOverdue.toLocaleString('en-IN')}`,
          },
          shares: {
            activeAccounts: sumField((s) => s.shareAccounts),
            totalBalance: sumField((s) => s.shareBalance),
            extraLabel: 'सभासद',
            extraValue: `${sumField((s) => s.totalMembers)}`,
          },
        },
        approvals: deepClone(filteredApprovals),
        agents: deepClone(filteredAgents),
        overdueLoans: deepClone(filteredOverdue),
        maturityItems: deepClone(filteredMaturities),
        eodChecklist,
      };
    }

    // Live CBS Mode: call Phase 2 /api/mobile-manager/command-center first (graceful fallback on 404)
    const branchParam = branchId !== 'ALL' ? { branchId } : undefined;
    try {
      const cmdRes = await apiClient.get('/api/mobile-manager/command-center', { params: branchParam });
      const payload = cmdRes.data || {};
      if (payload.portfolio) {
        if (Array.isArray(payload.recentCollections)) {
          const mappedCols: CollectionRecord[] = payload.recentCollections.map((c: any, idx: number) => ({
            id: c.id || `adm_col_${c.receiptNo || idx}`,
            transactionId: c.receiptNo || `txn_${idx}`,
            receiptNo: c.receiptNo || '',
            accountId: c.accountNumber || '',
            accountNumber: c.accountNumber || '',
            customerName: c.customerName || '',
            agentId: c.agentId || c.agentName || '',
            agentName: c.agentName || '',
            amount: Number(c.amount ?? 0),
            productType:
              c.productType === 'LOAN' || c.productType === 'SAVING' || c.productType === 'RD'
                ? c.productType
                : 'PIGMY',
            paymentMode: c.paymentMode === 'UPI' || c.paymentMode === 'BANK_TRANSFER' ? c.paymentMode : 'CASH',
            timestamp: c.timestamp ? new Date(c.timestamp).toLocaleString('en-IN') : '',
            collectionTimestamp: c.timestamp,
            status: 'VERIFIED',
            syncStatus: 'SYNCED',
          }));
          setCollections(mappedCols);
        }
        const liveAgents: ManagerAgentControlItem[] = Array.isArray(payload.agents) ? payload.agents : [];
        const rawApprovals: ManagerApprovalItem[] = Array.isArray(payload.approvals) ? payload.approvals : [];
        const liveApprovals: ManagerApprovalItem[] = rawApprovals.map((item) => {
          const parsedSub = parseStructuredSubtitle(item.subtitle);
          const existingDetails = Array.isArray(item.details) ? item.details : [];
          if (parsedSub.length > 0) {
            const existingLabels = new Set(existingDetails.map((d) => d.label.trim().toLowerCase()));
            const merged = [
              ...existingDetails,
              ...parsedSub.filter((d) => !existingLabels.has(d.label.trim().toLowerCase())),
            ];
            return { ...item, details: merged };
          }
          return item;
        });
        setAgents(liveAgents);
        setManagerAgents(liveAgents);
        setManagerApprovals(liveApprovals);

        return {
          branches:
            Array.isArray(payload.branches) && payload.branches.length > 0
              ? payload.branches
              : [
                  {
                    id: 'ALL',
                    name: currentUser.name || 'Live CBS Branch',
                    shortName: 'Live CBS',
                    code: 'LIVE',
                    eodStatus: 'OPEN',
                    businessDate: todayDisplay,
                  },
                ],
          portfolio: payload.portfolio,
          approvals: liveApprovals,
          agents: liveAgents,
          overdueLoans: Array.isArray(payload.overdueLoans) ? payload.overdueLoans : [],
          maturityItems: Array.isArray(payload.maturityItems) ? payload.maturityItems : [],
          eodChecklist: Array.isArray(payload.eodChecklist) ? payload.eodChecklist : [],
        };
      }
    } catch (cmdErr: any) {
      if (cmdErr?.response?.status !== 404) {
        console.warn('mobile-manager/command-center failed, falling back to legacy summary:', cmdErr?.message);
      }
    }

    // Legacy Fallback: gracefully aggregate /api/Dashboard/summary + /api/Dashboard/mobile-admin-summary
    const [dashRes, mobRes] = await Promise.allSettled([
      apiClient.get('/api/Dashboard/summary', { params: branchParam }),
      apiClient.get('/api/Dashboard/mobile-admin-summary', { params: branchParam }),
    ]);

    const dash = dashRes.status === 'fulfilled' ? dashRes.value.data || {} : {};
    const mob = mobRes.status === 'fulfilled' ? mobRes.value.data || {} : {};

    if (Array.isArray(mob.recentCollections)) {
      const mappedCols: CollectionRecord[] = mob.recentCollections.map((c: any, idx: number) => ({
        id: `adm_col_${c.receiptNo || idx}`,
        transactionId: c.receiptNo || `txn_${idx}`,
        receiptNo: c.receiptNo || '',
        accountId: c.accountNumber || '',
        accountNumber: c.accountNumber || '',
        customerName: c.customerName || '',
        agentId: c.agentName || '',
        agentName: c.agentName || '',
        amount: Number(c.amount ?? 0),
        productType: 'PIGMY',
        paymentMode: c.paymentMode === 'UPI' || c.paymentMode === 'BANK_TRANSFER' ? c.paymentMode : 'CASH',
        timestamp: c.timestamp ? new Date(c.timestamp).toLocaleString('en-IN') : '',
        collectionTimestamp: c.timestamp,
        status: 'VERIFIED',
        syncStatus: 'SYNCED',
      }));
      setCollections(mappedCols);
    }

    const liveAgents: ManagerAgentControlItem[] = Array.isArray(mob.agents)
      ? mob.agents.map((a: any) => ({
          id: a.id || `agt_${a.agentId ?? a.pigmyAgentID ?? ''}`,
          name: a.name || a.agentName || 'Agent',
          phone: a.phone || a.mobileNo || '',
          assignedCustomersCount: Number(a.assignedCustomersCount ?? 0),
          todayTargetAmount: Number(a.todayTargetAmount ?? 0),
          todayCollectedAmount: Number(a.todayCollectedAmount ?? 0),
          pendingCustomersCount: Number(a.pendingCustomersCount ?? 0),
          status: a.status === 'ACTIVE' ? 'ACTIVE' : a.status === 'ON_FIELD' ? 'ON_FIELD' : 'OFFLINE',
          branchId: Number(a.branchId ?? 1),
          branchName: 'Live CBS Branch',
          cashInHand: Number(a.todayCollectedAmount ?? 0),
          cashLimit: 20000,
          todayCashAmount: Number(a.todayCollectedAmount ?? 0),
          todayUpiAmount: 0,
          isLocked: false,
          lastRemittanceDate: '-',
        }))
      : [];
    setAgents(liveAgents);

    const fdBal = Number(dash.fixedDeposit?.totalBalance ?? 0);
    const savBal = Number(dash.saving?.totalBalance ?? 0);
    const pigBal = Number(dash.pigmy?.totalBalance ?? mob.totalBalance ?? 0);
    const rdBal = Number(dash.recurringDeposit?.totalBalance ?? 0);
    const totalDep = fdBal + savBal + pigBal + rdBal;
    const loanOut = Number(dash.loan?.principalBalance ?? 0);
    const loanOvd = Number(dash.loan?.overdueBalance ?? 0);
    const cdRatio = totalDep > 0 ? Math.round((loanOut / totalDep) * 1000) / 10 : 0;
    const todaysCol = Number(mob.todaysCollection ?? 0);

    return {
      branches: [
        {
          id: 'ALL',
          name: currentUser.name || 'Live CBS Branch',
          shortName: 'Live CBS',
          code: 'LIVE',
          eodStatus: 'OPEN',
          businessDate: todayDisplay,
        },
      ],
      portfolio: {
        branchId: 'ALL',
        branchName: currentUser.name || 'Live CBS Branch',
        businessDate: todayDisplay,
        eodStatus: 'OPEN',
        totalDeposits: totalDep,
        totalLoanOutstanding: loanOut,
        totalLoanOverdue: loanOvd,
        npaPercent: loanOut > 0 ? Math.round((loanOvd / loanOut) * 1000) / 10 : 0,
        cdRatioPercent: cdRatio,
        branchCashInHand: todaysCol,
        openingCash: 0,
        todayReceipts: todaysCol,
        todayPayments: 0,
        todayCashCollection: todaysCol,
        todayUpiCollection: 0,
        todaysReceiptsCount: Number(mob.todaysReceiptsCount ?? 0),
        totalMembers: Number(dash.members?.totalMembers ?? 0),
        fd: {
          activeAccounts: Number(dash.fixedDeposit?.activeAccounts ?? 0),
          totalBalance: fdBal,
          extraLabel: 'मॅच्युअर बाकी',
          extraValue: `${Number(dash.fixedDeposit?.maturedUnclosedAccounts ?? 0)} खाती`,
        },
        saving: {
          activeAccounts: Number(dash.saving?.activeAccounts ?? 0),
          totalBalance: savBal,
        },
        pigmy: {
          activeAccounts: Number(dash.pigmy?.activeAccounts ?? mob.activeAccountsCount ?? 0),
          totalBalance: pigBal,
          extraLabel: 'आज संकलन',
          extraValue: `₹${todaysCol.toLocaleString('en-IN')}`,
        },
        rd: {
          activeAccounts: Number(dash.recurringDeposit?.activeAccounts ?? 0),
          totalBalance: rdBal,
        },
        loan: {
          activeAccounts: Number(dash.loan?.activeAccounts ?? 0),
          totalBalance: loanOut,
          extraLabel: 'थकबाकी',
          extraValue: `₹${loanOvd.toLocaleString('en-IN')}`,
        },
        shares: {
          activeAccounts: Number(dash.shares?.activeAccounts ?? 0),
          totalBalance: Number(dash.shares?.totalBalance ?? 0),
          extraLabel: 'सभासद',
          extraValue: `${Number(dash.members?.totalMembers ?? 0)}`,
        },
      },
      approvals: [],
      agents: liveAgents,
      overdueLoans: [],
      maturityItems: [],
      eodChecklist: [
        {
          id: 'live_sync',
          label: 'Live CBS जोडणी सक्रिय',
          status: 'OK',
          detail: 'मुख्य CBS सर्व्हरवरून आकडेवारी प्राप्त झाली आहे',
        },
      ],
    };
  };

  const updateManagerApproval = async (
    id: string,
    status: ManagerApprovalStatus,
    remarks?: string
  ) => {
    if (!isDemoMode) {
      const parts = String(id).split(':');
      const source = parts[0];
      const numericId = parseInt(parts[1] || '', 10);
      if (!source || !Number.isFinite(numericId) || numericId <= 0) {
        throw new Error('अवैध मंजुरी आयडी स्वरूप.');
      }
      try {
        await apiClient.post(`/api/mobile-manager/approvals/${source}/${numericId}/decision`, {
          status,
          remarks: remarks || undefined,
        });
      } catch (err: any) {
        const msg = err?.response?.data?.message || err?.message || 'मंजुरी निर्णय सेव्ह करताना त्रुटी आली.';
        throw new Error(msg);
      }
    }

    setManagerApprovals((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, status, remarks: remarks || item.remarks } : item
      )
    );
    // Sync decision back to Customer Service Request Tracker if linked
    setCustomerServiceRequests((prev) =>
      prev.map((req) => {
        if (req.linkedApprovalId !== id) return req;
        const mappedStatus =
          status === 'APPROVED'
            ? 'APPROVED'
            : status === 'REJECTED'
            ? 'REJECTED'
            : 'PENDING';
        return { ...req, status: mappedStatus };
      })
    );
  };

  const toggleManagerAgentLock = async (targetAgentId: string) => {
    if (!isDemoMode) {
      const rawId = parsePositiveId(targetAgentId);
      if (!rawId) {
        throw new Error('वैध एजंट आयडी आढळला नाही.');
      }
      try {
        await apiClient.post(`/api/mobile-manager/agents/${rawId}/toggle-lock`);
      } catch (err: any) {
        const msg = err?.response?.data?.message || err?.message || 'एजंट लॉक बदलताना त्रुटी आली.';
        throw new Error(msg);
      }
    }

    setManagerAgents((prev) =>
      prev.map((a) =>
        a.id === targetAgentId
          ? { ...a, isLocked: !a.isLocked, status: !a.isLocked ? 'OFFLINE' : 'ON_FIELD' }
          : a
      )
    );
  };

  const acceptManagerAgentRemittance = async (targetAgentId: string, amount: number) => {
    const cleanAmt = Math.max(0, Number(amount) || 0);
    if (cleanAmt <= 0) return;

    if (!isDemoMode) {
      const rawId = parsePositiveId(targetAgentId);
      if (!rawId) {
        throw new Error('वैध एजंट आयडी आढळला नाही.');
      }
      try {
        await apiClient.post(`/api/mobile-manager/agents/${rawId}/remit-cash`, {
          amount: cleanAmt,
        });
      } catch (err: any) {
        const msg = err?.response?.data?.message || err?.message || 'रोख जमा नोंदवताना त्रुटी आली.';
        throw new Error(msg);
      }
    }

    const target = managerAgents.find((a) => a.id === targetAgentId);
    const settled = target ? Math.min(target.cashInHand, cleanAmt) : cleanAmt;

    setManagerAgents((prev) =>
      prev.map((a) => {
        if (a.id !== targetAgentId) return a;
        const remainingCash = Math.max(0, a.cashInHand - settled);
        return {
          ...a,
          cashInHand: remainingCash,
          isLocked: remainingCash > a.cashLimit ? a.isLocked : false,
          status: remainingCash > a.cashLimit ? a.status : 'ON_FIELD',
          lastRemittanceDate: 'आत्ताच जमा',
        };
      })
    );

    if (target) {
      setManagerRemittedCashByBranch((prev) => ({
        ...prev,
        [target.branchId]: (prev[target.branchId] || 0) + settled,
      }));
    }
  };

  const fetchCustomerPortalOverview = async () => {
    if (isDemoMode) {
      const { pigmyAccounts, savingAccounts, rdAccounts, fdAccounts, loanAccounts } = demoPortalAccounts;
      const totalSavingsAndDeposits = [
        ...pigmyAccounts,
        ...savingAccounts,
        ...rdAccounts,
        ...fdAccounts,
      ].reduce((sum, a) => sum + Number(a.balance || 0), 0);
      const totalLoanOutstanding = loanAccounts.reduce((sum, a) => sum + Number(a.balance || 0), 0);
      return {
        summary: {
          ...DEMO_CUSTOMER_PORTAL_DATA.customerInfo,
          totalSavingsAndDeposits,
          totalLoanOutstanding,
          counts: {
            pigmy: pigmyAccounts.length,
            saving: savingAccounts.length,
            rd: rdAccounts.length,
            fd: fdAccounts.length,
            loan: loanAccounts.length,
          },
        },
        accounts: deepClone(demoPortalAccounts),
      };
    }
    const [sumRes, accRes] = await Promise.all([
      apiClient.get('/api/customer/summary'),
      apiClient.get('/api/customer/accounts'),
    ]);
    return {
      summary: sumRes.data,
      accounts: accRes.data,
    };
  };

  const fetchCustomerAccountPassbook = async (productType: string, accountId: number) => {
    if (isDemoMode) {
      const key = `${productType.toUpperCase()}_${accountId}`;
      const existing = demoPassbooks[key];
      if (existing) {
        return deepClone(existing);
      }
      return {
        productType,
        accountNo: String(accountId),
        currentBalance: 0,
        transactions: [],
      };
    }
    const res = await apiClient.get(`/api/customer/passbook/${productType}/${accountId}`);
    return res.data;
  };

  const fetchCustomerFullPortal = async (): Promise<CustomerFullPortalPayload> => {
    if (isDemoMode) {
      const { pigmyAccounts, savingAccounts, rdAccounts, fdAccounts, loanAccounts } = demoPortalAccounts;
      const totalSavingsAndDeposits = [
        ...pigmyAccounts,
        ...savingAccounts,
        ...rdAccounts,
        ...fdAccounts,
      ].reduce((sum, a) => sum + Number(a.balance || 0), 0);
      const totalLoanOutstanding = loanAccounts.reduce((sum, a) => sum + Number(a.balance || 0), 0);

      // Build unified recent activity across all customer passbooks
      const allAccountsFlat = [
        ...pigmyAccounts,
        ...savingAccounts,
        ...rdAccounts,
        ...fdAccounts,
        ...loanAccounts,
      ];
      const recentActivity: CustomerRecentActivityItem[] = [];
      for (const acc of allAccountsFlat) {
        const key = `${acc.productType}_${acc.accountId}`;
        const pb = demoPassbooks[key];
        if (!pb) continue;
        pb.transactions.slice(0, 3).forEach((tx) => {
          recentActivity.push({
            id: `${key}_${tx.id}`,
            accountId: acc.accountId,
            productType: acc.productType,
            accountNo: acc.accountNo,
            date: tx.date,
            narration: tx.narration,
            reference: tx.reference,
            crAmount: tx.crAmount,
            drAmount: tx.drAmount,
            balance: tx.balance,
          });
        });
      }
      // Put freshest (highest numeric timestamp IDs or 'आज') first
      recentActivity.sort((a, b) => {
        const aToday = a.date.includes('आज') || a.date.includes('/') ? 1 : 0;
        const bToday = b.date.includes('आज') || b.date.includes('/') ? 1 : 0;
        return bToday - aToday;
      });

      return {
        summary: {
          ...DEMO_CUSTOMER_PORTAL_DATA.customerInfo,
          totalSavingsAndDeposits,
          totalLoanOutstanding,
          totalShareAmount: DEMO_CUSTOMER_SHARE_ACCOUNT.totalShareAmount,
          counts: {
            pigmy: pigmyAccounts.length,
            saving: savingAccounts.length,
            rd: rdAccounts.length,
            fd: fdAccounts.length,
            loan: loanAccounts.length,
          },
        },
        accounts: deepClone(demoPortalAccounts),
        shareAccount: deepClone(DEMO_CUSTOMER_SHARE_ACCOUNT),
        dueReminders: deepClone(DEMO_CUSTOMER_DUE_REMINDERS),
        recentActivity: recentActivity.slice(0, 8),
        interestRates: deepClone(DEMO_CUSTOMER_INTEREST_RATES),
        profile: deepClone(DEMO_CUSTOMER_PROFILE),
        serviceRequests: deepClone(customerServiceRequests),
      };
    }

    // Live Mode: call Phase 2 /api/customer/full-portal first (graceful fallback on 404)
    try {
      const fullRes = await apiClient.get('/api/customer/full-portal');
      const d = fullRes.data;
      if (d && d.summary) {
        const liveReqs: CustomerServiceRequest[] = Array.isArray(d.serviceRequests) ? d.serviceRequests : [];
        setCustomerServiceRequests(liveReqs);
        return {
          summary: d.summary,
          accounts: d.accounts || {
            pigmyAccounts: [],
            savingAccounts: [],
            rdAccounts: [],
            fdAccounts: [],
            loanAccounts: [],
          },
          shareAccount: d.shareAccount || {
            memberNo: d.summary.cifNo || '-',
            certificateNo: '-',
            totalShares: 0,
            faceValue: 100,
            totalShareAmount: 0,
            lastDividendPercent: 0,
            lastDividendAmount: 0,
            lastDividendYear: '-',
            status: 'Active',
          },
          dueReminders: Array.isArray(d.dueReminders) ? d.dueReminders : [],
          recentActivity: Array.isArray(d.recentActivity) ? d.recentActivity : [],
          interestRates: Array.isArray(d.interestRates) ? d.interestRates : [],
          profile: d.profile || {
            customerId: Number(d.summary.customerId ?? 0),
            cifNo: d.summary.cifNo || '-',
            memberNo: d.summary.cifNo || '-',
            customerName: d.summary.customerName || 'खातेदार',
            mobileNo: d.summary.mobileNo || '-',
            email: '',
            address: '-',
            branchName: d.summary.branchName || 'मुख्य शाखा',
            branchPhone: '',
            branchAddress: '-',
            branchTimings: '-',
            kycVerified: false,
            maskedAadhaar: '-',
            maskedPan: '-',
            nomineeName: '-',
            nomineeRelation: '-',
            assignedAgentName: '-',
            assignedAgentPhone: '',
          },
          serviceRequests: liveReqs,
        };
      }
    } catch (fullErr: any) {
      if (fullErr?.response?.status !== 404) {
        console.warn('customer/full-portal failed, falling back to legacy overview:', fullErr?.message);
      }
    }

    // Legacy Fallback: safely pull existing /api/customer/summary + /api/customer/accounts
    const overview = await fetchCustomerPortalOverview();
    const s = overview.summary || {};
    const a = overview.accounts || {
      pigmyAccounts: [],
      savingAccounts: [],
      rdAccounts: [],
      fdAccounts: [],
      loanAccounts: [],
    };
    return {
      summary: {
        customerId: Number(s.customerId ?? 0),
        cifNo: s.cifNo || currentUser.accountNumber || '',
        customerName: s.customerName || currentUser.name || 'खातेदार',
        mobileNo: s.mobileNo || currentUser.phone || '',
        branchName: s.branchName || 'Main Branch',
        totalSavingsAndDeposits: Number(s.totalSavingsAndDeposits ?? 0),
        totalLoanOutstanding: Number(s.totalLoanOutstanding ?? 0),
        totalShareAmount: 0,
        counts: s.counts || {
          pigmy: a.pigmyAccounts?.length || 0,
          saving: a.savingAccounts?.length || 0,
          rd: a.rdAccounts?.length || 0,
          fd: a.fdAccounts?.length || 0,
          loan: a.loanAccounts?.length || 0,
        },
      },
      accounts: {
        pigmyAccounts: a.pigmyAccounts || [],
        savingAccounts: a.savingAccounts || [],
        rdAccounts: a.rdAccounts || [],
        fdAccounts: a.fdAccounts || [],
        loanAccounts: a.loanAccounts || [],
      },
      shareAccount: {
        memberNo: s.cifNo || '-',
        certificateNo: '-',
        totalShares: 0,
        faceValue: 100,
        totalShareAmount: 0,
        lastDividendPercent: 0,
        lastDividendAmount: 0,
        lastDividendYear: '-',
        status: 'Active',
      },
      dueReminders: [],
      recentActivity: [],
      interestRates: [],
      profile: {
        customerId: Number(s.customerId ?? 0),
        cifNo: s.cifNo || currentUser.accountNumber || '-',
        memberNo: s.cifNo || currentUser.accountNumber || '-',
        customerName: s.customerName || currentUser.name || 'खातेदार',
        mobileNo: s.mobileNo || currentUser.phone || '-',
        email: '',
        address: '-',
        branchName: s.branchName || 'Main Branch',
        branchPhone: '',
        branchAddress: '-',
        branchTimings: '-',
        kycVerified: false,
        maskedAadhaar: '-',
        maskedPan: '-',
        nomineeName: '-',
        nomineeRelation: '-',
        assignedAgentName: '-',
        assignedAgentPhone: '',
      },
      serviceRequests: deepClone(customerServiceRequests),
    };
  };

  const submitCustomerServiceRequest = async (req: {
    type: CustomerServiceRequestType;
    title: string;
    subtitle: string;
    amount?: number;
    preferredSlot?: string;
    details?: { label: string; value: string }[];
    loanApplication?: LoanApplicationData;
  }): Promise<CustomerServiceRequest> => {
    const safeTitle = String(req.title || '').trim().slice(0, 140);
    const safeSubtitle = String(req.subtitle || '').trim().slice(0, 460);

    if (!isDemoMode) {
      try {
        const res = await apiClient.post('/api/customer/service-requests', {
          type: req.type,
          title: safeTitle,
          subtitle: safeSubtitle,
          amount: req.amount,
          preferredSlot: req.preferredSlot,
          details: req.details,
          loanApplication: req.loanApplication,
        });
        const created: CustomerServiceRequest = {
          ...res.data,
          details: Array.isArray(res.data?.details) && res.data.details.length > 0
            ? res.data.details
            : req.details,
          loanApplication: res.data?.loanApplication || req.loanApplication,
        };
        setCustomerServiceRequests((prev) => [created, ...prev]);
        return created;
      } catch (err: any) {
        const msg = err?.response?.data?.message || err?.message || 'सेवा विनंती पाठवताना त्रुटी आली.';
        throw new Error(msg);
      }
    }

    const now = new Date();
    const dateStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
    const refNo = `REQ-${now.getFullYear()}-${Math.floor(500 + Math.random() * 499)}`;
    const approvalId =
      req.type === 'LOAN_APPLY' || req.type === 'DEPOSIT_OPEN'
        ? `apr_cust_${Date.now()}`
        : undefined;

    const newItem: CustomerServiceRequest = {
      id: `creq_${Date.now()}`,
      referenceNo: refNo,
      type: req.type,
      title: safeTitle,
      subtitle: safeSubtitle,
      amount: req.amount,
      preferredSlot: req.preferredSlot,
      createdAt: `आज (${dateStr})`,
      status: req.type === 'DOORSTEP_PICKUP' ? 'ASSIGNED' : 'PENDING',
      linkedApprovalId: approvalId,
      details: req.details,
      loanApplication: req.loanApplication,
      ...(req.type === 'DOORSTEP_PICKUP'
        ? {
            assignedAgentId: 'agt_2',
            assignedAgentName: DEMO_CUSTOMER_PROFILE.assignedAgentName,
            accountNo: DEMO_CUSTOMER_PORTAL_DATA.accounts.pigmyAccounts[0]?.accountNo || '',
          }
        : {}),
    };

    setCustomerServiceRequests((prev) => [newItem, ...prev]);

    // Cross-Portal Demo Sync: Doorstep Pickup appears directly on the Assigned Pigmy Agent's Home screen!
    if (isDemoMode && req.type === 'DOORSTEP_PICKUP') {
      const pickupEntry: AgentPickupRequest = {
        id: `pck_${newItem.id}`,
        referenceNo: refNo,
        customerId: DEMO_CUSTOMER_PROFILE.customerId,
        customerName: currentUser.name || DEMO_CUSTOMER_PROFILE.customerName,
        customerPhone: currentUser.phone || DEMO_CUSTOMER_PROFILE.mobileNo,
        customerAddress: DEMO_CUSTOMER_PROFILE.address,
        accountNo: DEMO_CUSTOMER_PORTAL_DATA.accounts.pigmyAccounts[0]?.accountNo || '',
        title: safeTitle,
        subtitle: safeSubtitle,
        amount: req.amount,
        preferredSlot: req.preferredSlot,
        createdAt: `आज (${dateStr})`,
        status: 'ASSIGNED',
        assignedAgentId: 'agt_2',
        assignedAgentName: DEMO_CUSTOMER_PROFILE.assignedAgentName,
        linkedCustomerRequestId: newItem.id,
      };
      setAgentPickupRequests((prev) => [pickupEntry, ...prev]);
    }

    // Cross-Portal Demo Sync: Loan & Deposit requests appear directly in Manager's Approvals tab!
    if (isDemoMode && approvalId) {
      const mergedDetails: { label: string; value: string }[] = [
        { label: 'अर्ज संदर्भ क्र.', value: refNo },
        { label: 'CIF क्रमांक', value: req.loanApplication?.cifNo || currentUser.accountNumber || DEMO_CUSTOMER_PROFILE.cifNo },
        { label: 'मोबाईल क्र.', value: req.loanApplication?.mobileNo || currentUser.phone || DEMO_CUSTOMER_PROFILE.mobileNo },
        ...(req.details || []),
      ];
      setManagerApprovals((prev) => [
        {
          id: approvalId,
          category: req.type === 'LOAN_APPLY' ? 'LOAN_APP' : 'CUSTOMER_KYC',
          title: `${currentUser.name || DEMO_CUSTOMER_PROFILE.customerName} — ${safeTitle}`,
          subtitle: safeSubtitle,
          amount: Number(req.amount || 0),
          requestedBy: `${currentUser.name || DEMO_CUSTOMER_PROFILE.customerName} (खातेदार)`,
          requestedAt: 'आत्ताच',
          branchId: 1,
          branchName: req.loanApplication?.branchName || DEMO_CUSTOMER_PROFILE.branchName,
          status: 'PENDING',
          details: mergedDetails,
        },
        ...prev,
      ]);
    }

    return newItem;
  };

  const fetchCustomerLoanSchedule = async (loanAccountId: number): Promise<CustomerLoanEmiItem[]> => {
    if (isDemoMode) {
      return deepClone(DEMO_CUSTOMER_LOAN_SCHEDULE);
    }
    try {
      const res = await apiClient.get(`/api/customer/loan-schedule/${loanAccountId}`);
      return Array.isArray(res.data) ? res.data : [];
    } catch (err: any) {
      console.warn('Failed to fetch live loan schedule:', err?.message);
      return [];
    }
  };

  const changeCustomerMpin = async (
    oldPin: string,
    newPin: string
  ): Promise<{ success: boolean; message: string }> => {
    if (!newPin || !/^\d{4,6}$/.test(newPin.trim())) {
      throw new Error('नवीन mPIN ४ ते ६ अंकी संख्या असणे आवश्यक आहे.');
    }
    if (isDemoMode) {
      return {
        success: true,
        message: 'तुमचा नवीन mPIN यशस्वीरीत्या अपडेट झाला आहे!',
      };
    }
    if (!oldPin.trim()) {
      throw new Error('जुना mPIN प्रविष्ट करा.');
    }
    try {
      const res = await apiClient.post('/api/customer/change-mpin', {
        oldPin: oldPin.trim(),
        newPin: newPin.trim(),
      });
      return {
        success: Boolean(res.data?.success ?? true),
        message: res.data?.message || 'तुमचा नवीन mPIN यशस्वीरीत्या अपडेट झाला आहे!',
      };
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'mPIN बदलताना त्रुटी आली.';
      throw new Error(msg);
    }
  };

  // Save today's collection history to local storage so they remain in "Collected" tab even after sync
  useEffect(() => {
    if (!isAuthenticated || currentRole !== 'AGENT' || isDemoMode || collections.length === 0) return;
    const todayStr = new Date().toLocaleDateString();
    const todaysCollections = collections.filter(c => c.timestamp.startsWith(todayStr));
    if (todaysCollections.length > 0) {
      const seen = new Set<string>();
      const deduped = todaysCollections.filter(c => {
        const key = c.syncReferenceId || c.receiptNo || c.id;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      AsyncStorage.setItem('TODAYS_COLLECTIONS_HISTORY', JSON.stringify(deduped)).catch(e => console.log(e));
    }
  }, [collections, isAuthenticated, isDemoMode]);

  // Keep ref to latest bulkSyncCollections to avoid stale closures in NetInfo / AppState listeners
  const bulkSyncRef = useRef(bulkSyncCollections);
  bulkSyncRef.current = bulkSyncCollections;

  // Automatic Background Sync Listener (Agent only)
  useEffect(() => {
    if (!isAuthenticated || currentRole !== 'AGENT' || isDemoMode) return;

    const handleNetworkChange = (state: any) => {
      if (state.isConnected) {
        bulkSyncRef.current().catch(() => console.log('Auto-sync failed on network change'));
      }
    };

    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        bulkSyncRef.current().catch(() => console.log('Auto-sync failed on app foreground'));
      }
    };

    const unsubscribeNetInfo = NetInfo.addEventListener(handleNetworkChange);
    const appStateSubscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      unsubscribeNetInfo();
      appStateSubscription.remove();
    };
  }, [isAuthenticated, currentRole, agentId, isDemoMode]);

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        isDemoMode,
        sansthaName,
        selectedSanstha,
        selectSanstha,
        setDemoSansthaName,
        resetDemoData,
        currentRole,
        currentUser,
        login,
        loginDemo,
        switchDemoRole,
        logout,
        accounts,
        collections,
        agents,
        agentCustomers,
        managerApprovals,
        managerAgents,
        customerServiceRequests,
        agentPickupRequests,
        fetchAgentPickupRequests,
        updatePickupRequestStatus,
        fetchManagerCommandData,
        updateManagerApproval,
        toggleManagerAgentLock,
        acceptManagerAgentRemittance,
        fetchCustomerFullPortal,
        submitCustomerServiceRequest,
        fetchCustomerLoanSchedule,
        changeCustomerMpin,
        fetchAgentProfile,
        fetchAgentAccounts,
        fetchAgentCustomers,
        addCollectionRecord,
        lastCreatedReceipt,
        clearLastReceipt,
        getDashboardSummary,
        fetchDashboardSummary,
        checkLockStatus,
        createCustomer,
        fetchPigmySchemes,
        fetchDropdowns,
        bulkSyncCollections,
        retryFailedCollection,
        discardFailedCollection,
        getPassbookStatement,
        fetchPassbookStatement,
        getCollectionReport,
        fetchCollectionReport,
        getCommissionReport,
        fetchCommissionReport,
        fetchPigmyBookReport,
        fetchAdminSummary,
        activateCustomerTempPin,
        fetchCustomerPortalOverview,
        fetchCustomerAccountPassbook,
        authToken,
        isLoadingAccounts,
        refreshAgentData,
        fetchCustomerDoorstepProfile,
        collectMultiProduct
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
