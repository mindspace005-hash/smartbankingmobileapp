import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  Home,
  Wallet,
  Briefcase,
  Calculator,
  UserCircle2,
} from 'lucide-react-native';
import { useThemeColors } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/ToastProvider';
import {
  CollectionRecord,
  CustomerDueReminder,
  CustomerFullPortalPayload,
  CustomerPortalAccountItem,
  CustomerLoanEmiItem,
} from '../../types';
import { CustomerDashboardProvider, ServiceModalPrefill } from './CustomerDashboardContext';
import {
  CustomerPassbookModal,
  FdCertificateModal,
  LoanEmiScheduleModal,
  DueDetailsModal,
} from './CustomerModals';
import { CustomerHomeTab } from './tabs/CustomerHomeTab';
import { CustomerAccountsTab } from './tabs/CustomerAccountsTab';
import { CustomerServicesTab } from './tabs/CustomerServicesTab';
import { CustomerCalculatorsTab } from './tabs/CustomerCalculatorsTab';
import { CustomerProfileTab } from './tabs/CustomerProfileTab';
import { triggerLightHaptic, triggerSuccessHaptic, triggerErrorHaptic } from '../../utils/haptics';
import { PdfExportAction, exportLoanStatementPdf } from '../../utils/statementPdf';

interface CustomerDashboardProps {
  onSelectReceipt: (receipt: CollectionRecord) => void;
}

const Tab = createBottomTabNavigator();

export const CustomerDashboard: React.FC<CustomerDashboardProps> = () => {
  const { colors } = useThemeColors();
  const { showToast } = useToast();
  const {
    isDemoMode,
    collections,
    customerServiceRequests,
    managerApprovals,
    fetchCustomerFullPortal,
    fetchCustomerAccountPassbook,
    fetchCustomerLoanSchedule,
    submitCustomerServiceRequest,
  } = useAuth();

  const [data, setData] = useState<CustomerFullPortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hideBalances, setHideBalances] = useState(false);

  // Modals State
  const [passbookLoading, setPassbookLoading] = useState(false);
  const [passbookData, setPassbookData] = useState<{
    productType: string;
    accountNo: string;
    currentBalance: number;
    transactions: any[];
  } | null>(null);
  const [passbookAccountMeta, setPassbookAccountMeta] = useState<CustomerPortalAccountItem | null>(null);
  const [passbookLoanSchedule, setPassbookLoanSchedule] = useState<CustomerLoanEmiItem[]>([]);
  const [passbookDueReminder, setPassbookDueReminder] = useState<CustomerDueReminder | null>(null);
  const [loanPdfBusy, setLoanPdfBusy] = useState<PdfExportAction | null>(null);
  const [selectedFd, setSelectedFd] = useState<CustomerPortalAccountItem | null>(null);
  const [selectedLoan, setSelectedLoan] = useState<CustomerPortalAccountItem | null>(null);
  const [loanSchedule, setLoanSchedule] = useState<CustomerLoanEmiItem[]>([]);
  const [selectedDue, setSelectedDue] = useState<CustomerDueReminder | null>(null);
  const [selectedDueAccount, setSelectedDueAccount] = useState<CustomerPortalAccountItem | null>(null);
  const [dueSchedule, setDueSchedule] = useState<CustomerLoanEmiItem[]>([]);
  const [dueScheduleLoading, setDueScheduleLoading] = useState(false);
  const dueNavCallbackRef = useRef<(() => void) | null>(null);
  const [serviceModalPrefill, setServiceModalPrefill] = useState<ServiceModalPrefill | null>(null);

  const fetchRef = useRef(fetchCustomerFullPortal);
  fetchRef.current = fetchCustomerFullPortal;

  const reloadData = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const payload = await fetchRef.current();
      setData(payload);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'खाते माहिती लोड करताना अडचण आली.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Keep Customer portal synchronized in Demo Mode without triggering Live CBS infinite loops
  const demoSyncKey = useMemo(() => {
    if (!isDemoMode) return 'LIVE';
    const reqSig = customerServiceRequests.map((r) => `${r.id}:${r.status}`).join('|');
    const aprSig = managerApprovals.map((a) => `${a.id}:${a.status}`).join('|');
    return `${collections.length}_${reqSig}_${aprSig}`;
  }, [isDemoMode, collections.length, customerServiceRequests, managerApprovals]);

  useEffect(() => {
    let mounted = true;
    fetchRef
      .current()
      .then((payload) => {
        if (mounted) {
          setData(payload);
          setError(null);
          setLoading(false);
        }
      })
      .catch((err: any) => {
        if (mounted) {
          setError(err?.response?.data?.message || err?.message || 'खाते माहिती लोड करताना अडचण आली.');
          setLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [isDemoMode, demoSyncKey]);

  const toggleHideBalances = useCallback(() => {
    setHideBalances((p) => !p);
  }, []);

  const maskInr = useCallback(
    (amount: number) => {
      if (hideBalances) return '₹ •••••';
      return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
    },
    [hideBalances]
  );

  const openPassbook = useCallback(
    async (productType: string, accountId: number) => {
      if (productType === 'FD') return;
      triggerLightHaptic();
      setPassbookLoading(true);
      setPassbookData({ productType, accountNo: '', currentBalance: 0, transactions: [] });
      setPassbookLoanSchedule([]);

      const normType = String(productType || '').toUpperCase();
      const allAccounts: CustomerPortalAccountItem[] = [
        ...(data?.accounts.pigmyAccounts || []),
        ...(data?.accounts.savingAccounts || []),
        ...(data?.accounts.rdAccounts || []),
        ...(data?.accounts.fdAccounts || []),
        ...(data?.accounts.loanAccounts || []),
      ];
      const matchedAcc =
        allAccounts.find((a) => a.productType === normType && a.accountId === accountId) || null;
      setPassbookAccountMeta(matchedAcc);
      setPassbookData({
        productType: normType,
        accountNo: matchedAcc?.accountNo || '',
        currentBalance: Number(matchedAcc?.balance || 0),
        transactions: [],
      });

      const normAccNo = (val?: string) => String(val || '').replace(/\s+/g, '').toLowerCase();
      const matchedDue =
        (data?.dueReminders || []).find(
          (d) =>
            d.productType === normType &&
            matchedAcc &&
            normAccNo(d.accountNo) === normAccNo(matchedAcc.accountNo)
        ) || null;
      setPassbookDueReminder(matchedDue);

      try {
        const [pb, sched] = await Promise.all([
          fetchCustomerAccountPassbook(productType, accountId),
          normType === 'LOAN'
            ? fetchCustomerLoanSchedule(accountId).catch(() => [] as CustomerLoanEmiItem[])
            : Promise.resolve([] as CustomerLoanEmiItem[]),
        ]);
        const resolvedBalance =
          typeof pb?.currentBalance === 'number' && Number.isFinite(pb.currentBalance)
            ? pb.currentBalance
            : Number(matchedAcc?.balance || 0);
        setPassbookData({
          productType: pb?.productType || normType,
          accountNo: pb?.accountNo || matchedAcc?.accountNo || '',
          currentBalance: resolvedBalance,
          transactions: Array.isArray(pb?.transactions) ? pb.transactions : [],
        });
        setPassbookLoanSchedule(sched);
      } catch (err: any) {
        triggerErrorHaptic();
        showToast(
          err?.response?.data?.message || err?.message || 'पासबुक माहिती लोड करताना अडचण आली.',
          'error',
          'पासबुक त्रुटी'
        );
        setPassbookData(null);
      } finally {
        setPassbookLoading(false);
      }
    },
    [data?.accounts, data?.dueReminders, fetchCustomerAccountPassbook, fetchCustomerLoanSchedule, showToast]
  );

  const handleExportLoanPdf = useCallback(
    async (
      loan: CustomerPortalAccountItem,
      schedule: CustomerLoanEmiItem[],
      action: PdfExportAction,
      due?: CustomerDueReminder | null
    ) => {
      if (loanPdfBusy) return;
      triggerLightHaptic();
      setLoanPdfBusy(action);
      try {
        let txRows: {
          date: string;
          narration: string;
          reference?: string;
          drAmount: number;
          crAmount: number;
          balance?: number;
        }[] = [];
        try {
          const pb = await fetchCustomerAccountPassbook('LOAN', loan.accountId);
          txRows = (pb?.transactions || []).map((t: any) => ({
            date: t.date || '',
            narration: t.narration || t.type || '',
            reference: t.reference || '',
            drAmount: Number(t.drAmount || 0),
            crAmount: Number(t.crAmount || 0),
            balance: Number(t.balance || 0),
          }));
        } catch {
          txRows = [];
        }

        const normAccNo = (val?: string) => String(val || '').replace(/\s+/g, '').toLowerCase();
        const effectiveDue =
          due ??
          (data?.dueReminders || []).find(
            (d) => d.productType === 'LOAN' && normAccNo(d.accountNo) === normAccNo(loan.accountNo)
          ) ??
          null;

        await exportLoanStatementPdf(
          {
            customerName: data?.summary.customerName || 'खातेदार',
            cifNo: data?.summary.cifNo,
            memberNo: data?.shareAccount?.memberNo,
            branchName: data?.summary.branchName,
            loan,
            due: effectiveDue,
            transactions: txRows,
            schedule,
          },
          action
        );
        triggerSuccessHaptic();
      } catch (err: any) {
        triggerErrorHaptic();
        showToast(
          err?.message || 'कर्ज स्टेटमेंट PDF तयार करताना अडचण आली.',
          'error',
          'PDF त्रुटी'
        );
      } finally {
        setLoanPdfBusy(null);
      }
    },
    [data?.dueReminders, data?.summary, fetchCustomerAccountPassbook, loanPdfBusy, showToast]
  );

  const openFdCertificate = useCallback((fd: CustomerPortalAccountItem) => {
    triggerLightHaptic();
    setSelectedFd(fd);
  }, []);

  const openLoanSchedule = useCallback(
    async (loan: CustomerPortalAccountItem) => {
      triggerLightHaptic();
      setSelectedLoan(loan);
      const sched = await fetchCustomerLoanSchedule(loan.accountId);
      setLoanSchedule(sched);
    },
    [fetchCustomerLoanSchedule]
  );

  const openDueDetails = useCallback(
    async (due: CustomerDueReminder, onNavigateToServices?: () => void) => {
      triggerLightHaptic();
      dueNavCallbackRef.current = onNavigateToServices || null;
      setSelectedDue(due);
      setDueSchedule([]);

      const normAccNo = (val?: string) => String(val || '').replace(/\s+/g, '').toLowerCase();
      const targetAccNo = normAccNo(due.accountNo);
      const pool: CustomerPortalAccountItem[] =
        due.productType === 'LOAN'
          ? data?.accounts.loanAccounts || []
          : due.productType === 'RD'
          ? data?.accounts.rdAccounts || []
          : data?.accounts.pigmyAccounts || [];

      const matched =
        pool.find((a) => targetAccNo && normAccNo(a.accountNo) === targetAccNo) ||
        pool[0] ||
        null;
      setSelectedDueAccount(matched);

      if (due.productType === 'LOAN' && matched) {
        setDueScheduleLoading(true);
        try {
          const sched = await fetchCustomerLoanSchedule(matched.accountId);
          setDueSchedule(sched);
        } catch {
          setDueSchedule([]);
        } finally {
          setDueScheduleLoading(false);
        }
      } else {
        setDueScheduleLoading(false);
      }
    },
    [data?.accounts, fetchCustomerLoanSchedule]
  );

  const triggerServiceModal = useCallback((prefill: ServiceModalPrefill) => {
    setServiceModalPrefill(prefill);
  }, []);

  const clearServiceModalPrefill = useCallback(() => {
    setServiceModalPrefill(null);
  }, []);

  const handleRequestFdRenewal = async (fd: CustomerPortalAccountItem) => {
    try {
      const req = await submitCustomerServiceRequest({
        type: 'DEPOSIT_OPEN',
        title: `FD नूतनीकरण विनंती (${fd.accountNo})`,
        subtitle: `${fd.schemeName} • मॅच्युरिटी ${fd.maturityDate || ''}`,
        amount: fd.maturityAmount || fd.balance,
      });
      triggerSuccessHaptic();
      showToast(`नूतनीकरण विनंती क्र. ${req.referenceNo} शाखेकडे पाठवली!`, 'success', 'FD Renewal');
      setSelectedFd(null);
      if (!isDemoMode) {
        await reloadData();
      }
    } catch (err: any) {
      triggerErrorHaptic();
      showToast(err?.message || 'FD नूतनीकरण विनंती पाठवताना त्रुटी आली.', 'error', 'सर्व्हर त्रुटी');
    }
  };

  const pendingRequestsCount = useMemo(
    () => (data?.serviceRequests || []).filter((r) => r.status === 'PENDING').length,
    [data?.serviceRequests]
  );

  const ctxValue = useMemo(
    () => ({
      data,
      loading,
      refreshing,
      error,
      reloadData,
      hideBalances,
      toggleHideBalances,
      maskInr,
      openPassbook,
      openFdCertificate,
      openLoanSchedule,
      openDueDetails,
      serviceModalPrefill,
      triggerServiceModal,
      clearServiceModalPrefill,
    }),
    [
      data,
      loading,
      refreshing,
      error,
      reloadData,
      hideBalances,
      toggleHideBalances,
      maskInr,
      openPassbook,
      openFdCertificate,
      openLoanSchedule,
      openDueDetails,
      serviceModalPrefill,
      triggerServiceModal,
      clearServiceModalPrefill,
    ]
  );

  return (
    <CustomerDashboardProvider value={ctxValue}>
      <View style={{ flex: 1 }}>
        <Tab.Navigator
          screenOptions={{
            headerShown: false,
            tabBarHideOnKeyboard: true,
            tabBarActiveTintColor: colors.primaryDark,
            tabBarInactiveTintColor: colors.textMuted,
            tabBarStyle: {
              backgroundColor: colors.card,
              borderTopColor: colors.border,
              height: 62,
              paddingBottom: 7,
              paddingTop: 6,
            },
            tabBarLabelStyle: {
              fontSize: 10.5,
              fontWeight: '800',
            },
          }}
        >
          <Tab.Screen
            name="CustomerHome"
            component={CustomerHomeTab}
            options={{
              tabBarLabel: 'मुख्यपृष्ठ',
              tabBarIcon: ({ color, size }) => <Home size={size - 3} color={color} />,
            }}
          />
          <Tab.Screen
            name="CustomerAccounts"
            component={CustomerAccountsTab}
            options={{
              tabBarLabel: 'खाती',
              tabBarIcon: ({ color, size }) => <Wallet size={size - 3} color={color} />,
            }}
          />
          <Tab.Screen
            name="CustomerServices"
            component={CustomerServicesTab}
            options={{
              tabBarLabel: 'सेवा',
              tabBarBadge: pendingRequestsCount > 0 ? pendingRequestsCount : undefined,
              tabBarBadgeStyle: {
                backgroundColor: colors.primary,
                color: '#FFFFFF',
                fontSize: 10,
                fontWeight: '800',
              },
              tabBarIcon: ({ color, size }) => <Briefcase size={size - 3} color={color} />,
            }}
          />
          <Tab.Screen
            name="CustomerCalculators"
            component={CustomerCalculatorsTab}
            options={{
              tabBarLabel: 'कॅल्क्युलेटर',
              tabBarIcon: ({ color, size }) => <Calculator size={size - 3} color={color} />,
            }}
          />
          <Tab.Screen
            name="CustomerProfile"
            component={CustomerProfileTab}
            options={{
              tabBarLabel: 'प्रोफाइल',
              tabBarIcon: ({ color, size }) => <UserCircle2 size={size - 3} color={color} />,
            }}
          />
        </Tab.Navigator>

        {/* Shared Customer Detail Modals */}
        <CustomerPassbookModal
          visible={!!passbookData}
          loading={passbookLoading}
          customerName={data?.summary.customerName || 'खातेदार'}
          cifNo={data?.summary.cifNo}
          memberNo={data?.shareAccount?.memberNo}
          branchName={data?.summary.branchName}
          accountMeta={passbookAccountMeta}
          siblingAccounts={
            passbookData?.productType === 'SAVING' ? data?.accounts.savingAccounts || [] : []
          }
          onSwitchAccount={
            passbookData?.productType === 'SAVING'
              ? (accId) => openPassbook('SAVING', accId)
              : undefined
          }
          loanSchedule={passbookLoanSchedule}
          dueReminder={passbookDueReminder}
          passbookData={passbookData}
          onClose={() => {
            setPassbookData(null);
            setPassbookAccountMeta(null);
            setPassbookLoanSchedule([]);
            setPassbookDueReminder(null);
          }}
        />

        <FdCertificateModal
          visible={!!selectedFd}
          fd={selectedFd}
          customerName={data?.summary.customerName || 'खातेदार'}
          cifNo={data?.summary.cifNo || '-'}
          memberNo={data?.shareAccount?.memberNo}
          branchName={data?.summary.branchName}
          onClose={() => setSelectedFd(null)}
          onRequestRenewal={handleRequestFdRenewal}
        />

        <LoanEmiScheduleModal
          visible={!!selectedLoan}
          loan={selectedLoan}
          schedule={loanSchedule}
          pdfBusy={loanPdfBusy}
          onExportLoanPdf={
            selectedLoan
              ? (action) => handleExportLoanPdf(selectedLoan, loanSchedule, action)
              : undefined
          }
          onClose={() => setSelectedLoan(null)}
          onOpenPassbook={(loanId) => openPassbook('LOAN', loanId)}
        />

        <DueDetailsModal
          visible={!!selectedDue}
          due={selectedDue}
          account={selectedDueAccount}
          schedule={dueSchedule}
          scheduleLoading={dueScheduleLoading}
          pdfBusy={loanPdfBusy}
          onExportLoanPdf={
            selectedDue?.productType === 'LOAN' && selectedDueAccount
              ? (action) =>
                  handleExportLoanPdf(selectedDueAccount, dueSchedule, action, selectedDue)
              : undefined
          }
          onClose={() => {
            setSelectedDue(null);
            setSelectedDueAccount(null);
            setDueSchedule([]);
          }}
          onOpenPassbook={(productType, accountId) => {
            setSelectedDue(null);
            openPassbook(productType, accountId);
          }}
          onCallAgent={(due, account) => {
            const cleanAcc = String(account?.accountNo || due.accountNo || '').replace(/\s+/g, ' ').trim();
            setSelectedDue(null);
            triggerServiceModal({
              type: 'DOORSTEP_PICKUP',
              title: due.title,
              amount: String(Math.round(Number(due.amount || 0))),
              subtitle: cleanAcc ? `खाते क्र. ${cleanAcc} • देय दिनांक ${due.dueDate}` : undefined,
            });
            if (dueNavCallbackRef.current) {
              dueNavCallbackRef.current();
            }
          }}
        />
      </View>
    </CustomerDashboardProvider>
  );
};
