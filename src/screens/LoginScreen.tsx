import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Modal,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Landmark,
  User,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  Palette,
  Globe,
  ShieldCheck,
  Smartphone,
  KeyRound,
  Sparkles,
  Server,
  Briefcase,
  UserCheck,
  Users,
  Pencil,
  X,
  RotateCcw,
  Building2,
  CheckCircle2,
  Search,
} from 'lucide-react-native';
import { UserRole } from '../types';
import { useThemeColors } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { IS_SALES_DEMO_BUILD, IS_LIVE_ONLY_BUILD, SANSTHA_OPTIONS, SansthaKey } from '../config';
import { useToast } from '../components/ui/ToastProvider';
import { NetworkIndicator } from '../components/NetworkIndicator';
import { RADIUS } from '../theme/tokens';
import { triggerErrorHaptic, triggerLightHaptic, triggerSuccessHaptic } from '../utils/haptics';

interface LoginScreenProps {
  onLogin: (username?: string, password?: string, role?: UserRole, credential?: any) => Promise<void>;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLogin }) => {
  const {
    activateCustomerTempPin,
    loginDemo,
    sansthaName,
    selectedSanstha,
    selectSanstha,
    setDemoSansthaName,
  } = useAuth();
  const { showToast } = useToast();
  const [connectionMode, setConnectionMode] = useState<'DEMO' | 'LIVE'>(
    IS_LIVE_ONLY_BUILD ? 'LIVE' : 'DEMO'
  );
  const [selectedPortal, setSelectedPortal] = useState<UserRole>('AGENT');
  const [customerSetupMode, setCustomerSetupMode] = useState(false);
  const [showNameModal, setShowNameModal] = useState(false);
  const [customNameInput, setCustomNameInput] = useState('');
  const [showSansthaModal, setShowSansthaModal] = useState(false);
  const [sansthaSearch, setSansthaSearch] = useState('');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [cifNo, setCifNo] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [usernameFocused, setUsernameFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [error, setError] = useState('');

  const { colors, language, t, toggleTheme, toggleLanguage } = useThemeColors();

  const isDemo = IS_SALES_DEMO_BUILD ? true : IS_LIVE_ONLY_BUILD ? false : connectionMode === 'DEMO';

  const filteredSansthas = SANSTHA_OPTIONS.filter((opt) => {
    const q = sansthaSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      opt.name.toLowerCase().includes(q) ||
      opt.code.toLowerCase().includes(q) ||
      opt.city.toLowerCase().includes(q)
    );
  });

  const handlePickSanstha = async (key: SansthaKey) => {
    await selectSanstha(key);
    triggerSuccessHaptic();
    const chosen = SANSTHA_OPTIONS.find((s) => s.key === key);
    showToast(`${chosen?.name || key} निवडली!`, 'success', 'पतसंस्था सेट');
    setShowSansthaModal(false);
    setSansthaSearch('');
    setError('');
  };

  const handleSaveCustomSanstha = async () => {
    await setDemoSansthaName(customNameInput);
    triggerSuccessHaptic();
    showToast('क्लायंट पतसंस्थेचे नाव अपडेट केले!', 'success', 'Demo Branding');
    setShowNameModal(false);
  };

  const handleResetSansthaName = async () => {
    await setDemoSansthaName('');
    setCustomNameInput('');
    triggerLightHaptic();
    showToast('डिफॉल्ट नाव पुनर्स्थापित केले.', 'info', 'Demo Branding');
    setShowNameModal(false);
  };

  const portalLabel =
    selectedPortal === 'AGENT'
      ? 'पिग्मी एजंट'
      : selectedPortal === 'ADMIN'
      ? 'मॅनेजर'
      : 'खातेदार';

  const extractApiError = (err: any) => {
    const status = err?.response?.status;
    const data = err?.response?.data;
    if (typeof data === 'string' && data.trim().length > 0) {
      return data.trim();
    }
    if (data && typeof data === 'object') {
      if (typeof data.message === 'string' && data.message.trim().length > 0) {
        return data.message.trim();
      }
      if (typeof data.title === 'string' && data.title.trim().length > 0 && status !== 401) {
        return data.title.trim();
      }
    }
    if (status === 401) {
      return 'माहिती जुळली नाही किंवा सर्व्हरवर खातेदार सेवा अपडेट करणे बाकी आहे (401).';
    }
    return err?.message || 'लॉगिन अयशस्वी झाले. कृपया माहिती तपासा.';
  };

  const handleQuickDemo = async (role: UserRole) => {
    setError('');
    triggerSuccessHaptic();
    setLoading(true);
    try {
      await loginDemo(role, username.trim());
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    setError('');

    // Demo Mode: zero strict validation — any credentials (or direct tap) opens selected portal smoothly
    if (isDemo) {
      await handleQuickDemo(selectedPortal);
      return;
    }

    // Live Server Mode: preserve full CBS authentication
    if (selectedPortal === 'CUSTOMER' && customerSetupMode) {
      if (!username.trim() || !cifNo.trim() || password.trim().length < 4) {
        triggerErrorHaptic();
        setError('मोबाईल क्र., CIF क्रमांक आणि किमान ४ अंकी नवीन mPIN आवश्यक आहे.');
        return;
      }
      triggerLightHaptic();
      setLoading(true);
      try {
        await activateCustomerTempPin(username.trim(), cifNo.trim(), password.trim());
      } catch (err: any) {
        triggerErrorHaptic();
        setError(extractApiError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!username.trim() || !password.trim()) {
      triggerErrorHaptic();
      setError('युजरनेम / मोबाईल क्र. आणि पासवर्ड आवश्यक आहे.');
      return;
    }

    triggerLightHaptic();
    setLoading(true);
    try {
      await onLogin(username.trim(), password, selectedPortal === 'CUSTOMER' ? 'CUSTOMER' : undefined);
    } catch (err: any) {
      triggerErrorHaptic();
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const portalTabs: { key: UserRole; label: string }[] = [
    { key: 'AGENT', label: 'पिग्मी एजंट' },
    { key: 'ADMIN', label: 'मॅनेजर' },
    { key: 'CUSTOMER', label: 'खातेदार' },
  ];

  const usernamePlaceholder = isDemo
    ? selectedPortal === 'AGENT'
      ? 'युजरनेम (उदा. agent — ऐच्छिक)'
      : selectedPortal === 'ADMIN'
      ? 'युजरनेम (उदा. manager — ऐच्छिक)'
      : 'मोबाईल / CIF (उदा. CIF0001 — ऐच्छिक)'
    : selectedPortal === 'CUSTOMER'
    ? 'नोंदणीकृत मोबाईल क्र. किंवा CIF'
    : t.usernamePlaceholder;

  const passwordPlaceholder = isDemo
    ? 'पासवर्ड / mPIN (डेमोसाठी ऐच्छिक)'
    : selectedPortal === 'CUSTOMER'
    ? customerSetupMode
      ? 'नवीन ४–६ अंकी mPIN सेट करा'
      : 'mPIN (किंवा पहिली वेळ असल्यास CIF क्र.)'
    : t.passwordPlaceholder;

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={colors.gradientColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.headerSection}
        >
          <View style={styles.decCircle1} />
          <View style={styles.decCircle2} />

          <View style={styles.topUtilityRow}>
            <NetworkIndicator />
            <View style={styles.utilityBtns}>
              {IS_SALES_DEMO_BUILD ? (
                <View
                  style={[
                    styles.utilityBtn,
                    { backgroundColor: 'rgba(251, 191, 36, 0.28)', borderColor: '#FDE68A' },
                  ]}
                >
                  <Sparkles size={13} color="#FDE68A" />
                  <Text style={[styles.utilityBtnText, { color: '#FEF3C7' }]}>SALES DEMO</Text>
                </View>
              ) : IS_LIVE_ONLY_BUILD ? (
                <View
                  style={[
                    styles.utilityBtn,
                    { backgroundColor: 'rgba(16, 185, 129, 0.26)', borderColor: '#A7F3D0' },
                  ]}
                >
                  <Server size={12} color="#A7F3D0" />
                  <Text style={[styles.utilityBtnText, { color: '#ECFDF5' }]}>LIVE CBS</Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={[
                    styles.utilityBtn,
                    isDemo && { backgroundColor: 'rgba(251, 191, 36, 0.28)', borderColor: '#FDE68A' },
                  ]}
                  onPress={() => {
                    triggerLightHaptic();
                    setConnectionMode((prev) => (prev === 'DEMO' ? 'LIVE' : 'DEMO'));
                    setCustomerSetupMode(false);
                    setError('');
                  }}
                  activeOpacity={0.75}
                >
                  {isDemo ? <Sparkles size={13} color="#FDE68A" /> : <Server size={13} color="#FFFFFF" />}
                  <Text style={[styles.utilityBtnText, isDemo && { color: '#FEF3C7' }]}>
                    {isDemo ? 'DEMO' : 'LIVE'}
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.utilityBtn}
                onPress={() => {
                  triggerLightHaptic();
                  toggleLanguage();
                }}
                activeOpacity={0.75}
              >
                <Globe size={14} color="#FFFFFF" />
                <Text style={styles.utilityBtnText}>{language === 'mr' ? 'MR' : 'EN'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.utilityBtn}
                onPress={() => {
                  triggerLightHaptic();
                  toggleTheme();
                }}
                activeOpacity={0.75}
              >
                <Palette size={15} color="#FDE68A" />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.brandBlock}>
            <View style={styles.emblemOuter}>
              <Landmark size={34} color="#FFFFFF" strokeWidth={2} />
            </View>
            <Text style={styles.bankTitle}>{sansthaName}</Text>
            <Text style={[styles.bankSub, { color: colors.headerSubtext }]}>{t.appTagline}</Text>
            {isDemo ? (
              <TouchableOpacity
                style={styles.customNamePill}
                onPress={() => {
                  triggerLightHaptic();
                  setCustomNameInput(sansthaName);
                  setShowNameModal(true);
                }}
                activeOpacity={0.8}
              >
                <Pencil size={11} color="#FEF3C7" />
                <Text style={styles.customNamePillText}>क्लायंट पतसंस्थेचे नाव बदला</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.customNamePill}
                onPress={() => {
                  triggerLightHaptic();
                  setShowSansthaModal(true);
                }}
                activeOpacity={0.8}
              >
                <Building2 size={12} color="#FEF3C7" />
                <Text style={styles.customNamePillText}>पतसंस्था बदला (Select Society)</Text>
              </TouchableOpacity>
            )}
          </View>
        </LinearGradient>

        <View style={styles.cardWrap}>
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                shadowColor: colors.primaryDark,
              },
            ]}
          >
            {/* Unified 3-Portal Role Switcher */}
            <View style={[styles.roleSwitch, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
              {portalTabs.map((tab) => {
                const active = selectedPortal === tab.key;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    style={[styles.roleTab, active && { backgroundColor: colors.primaryDark }]}
                    onPress={() => {
                      triggerLightHaptic();
                      setSelectedPortal(tab.key);
                      if (tab.key !== 'CUSTOMER') setCustomerSetupMode(false);
                      setError('');
                    }}
                  >
                    <Text
                      style={[styles.roleTabText, { color: active ? '#FFFFFF' : colors.textSecondary }]}
                      numberOfLines={1}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.titleRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.signInTitle, { color: colors.text }]}>
                  {isDemo
                    ? `${portalLabel} डेमो लॉगिन`
                    : selectedPortal === 'CUSTOMER'
                    ? customerSetupMode
                      ? 'खातेदार तात्पुरता mPIN सेट करा'
                      : 'खातेदार लॉगिन'
                    : selectedPortal === 'ADMIN'
                    ? 'मॅनेजर / अ‍ॅडमिन लॉगिन'
                    : t.signInTitle}
                </Text>
                <Text style={[styles.signInSub, { color: colors.textMuted }]}>
                  {isDemo
                    ? 'कोणत्याही व्हॅलिडेशनशिवाय थेट डेमो सुरू करा'
                    : selectedPortal === 'CUSTOMER'
                    ? customerSetupMode
                      ? 'नोंदणीकृत मोबाईल व CIF क्र. ने नवीन mPIN सेट करा'
                      : 'मोबाईल क्र. / CIF आणि तुमचा mPIN प्रविष्ट करा'
                    : t.signInSub}
                </Text>
              </View>
            </View>

            {error !== '' && (
              <View style={[styles.errorBox, { backgroundColor: colors.dangerBg, borderColor: '#FCA5A5' }]}>
                <AlertCircle size={16} color={colors.dangerText} />
                <Text style={[styles.errorText, { color: colors.dangerText }]}>{error}</Text>
              </View>
            )}

            {/* Username / Mobile Input */}
            <View
              style={[
                styles.inputField,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                usernameFocused && { borderColor: colors.primary, backgroundColor: '#FFFFFF' },
              ]}
            >
              {selectedPortal === 'CUSTOMER' ? (
                <Smartphone size={18} color={usernameFocused ? colors.primary : colors.textMuted} />
              ) : (
                <User size={18} color={usernameFocused ? colors.primary : colors.textMuted} />
              )}
              <TextInput
                style={[styles.textInput, { color: colors.text }]}
                placeholder={usernamePlaceholder}
                placeholderTextColor={colors.textMuted}
                value={username}
                onChangeText={(txt) => {
                  setUsername(txt);
                  if (error) setError('');
                }}
                onFocus={() => setUsernameFocused(true)}
                onBlur={() => setUsernameFocused(false)}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType={!isDemo && selectedPortal === 'CUSTOMER' && customerSetupMode ? 'phone-pad' : 'default'}
                returnKeyType="next"
              />
            </View>

            {/* CIF Input (only during Live First-Time Temp PIN Activation) */}
            {!isDemo && selectedPortal === 'CUSTOMER' && customerSetupMode && (
              <View style={[styles.inputField, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
                <KeyRound size={18} color={colors.textMuted} />
                <TextInput
                  style={[styles.textInput, { color: colors.text }]}
                  placeholder="ग्राहक CIF क्रमांक (उदा. CIF0001)"
                  placeholderTextColor={colors.textMuted}
                  value={cifNo}
                  onChangeText={(txt) => {
                    setCifNo(txt);
                    if (error) setError('');
                  }}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
              </View>
            )}

            {/* Password / mPIN Input */}
            <View
              style={[
                styles.inputField,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                passwordFocused && { borderColor: colors.primary, backgroundColor: '#FFFFFF' },
              ]}
            >
              <Lock size={18} color={passwordFocused ? colors.primary : colors.textMuted} />
              <TextInput
                style={[styles.textInput, { color: colors.text }]}
                placeholder={passwordPlaceholder}
                placeholderTextColor={colors.textMuted}
                value={password}
                onChangeText={(txt) => {
                  setPassword(txt);
                  if (error) setError('');
                }}
                onFocus={() => setPasswordFocused(true)}
                onBlur={() => setPasswordFocused(false)}
                secureTextEntry={!showPassword}
                keyboardType={!isDemo && selectedPortal === 'CUSTOMER' && customerSetupMode ? 'numeric' : 'default'}
                returnKeyType="done"
                onSubmitEditing={handleLogin}
              />
              <TouchableOpacity
                onPress={() => setShowPassword((prev) => !prev)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                {showPassword ? (
                  <EyeOff size={18} color={colors.textMuted} />
                ) : (
                  <Eye size={18} color={colors.textMuted} />
                )}
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.85}
              style={styles.submitShadow}
            >
              <LinearGradient
                colors={[colors.primary, colors.primaryMid]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.submitBtn}
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.submitText}>
                      {isDemo
                        ? `${portalLabel} डेमो सुरू करा`
                        : selectedPortal === 'CUSTOMER' && customerSetupMode
                        ? 'mPIN सेट करा आणि प्रवेश घ्या'
                        : t.signInBtn}
                    </Text>
                    <ArrowRight size={18} color="#FFFFFF" strokeWidth={2.4} />
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>

            {/* Quick 1-Tap Demo Launch Buttons */}
            {isDemo && (
              <View style={styles.quickDemoBlock}>
                <View style={styles.quickDemoHeader}>
                  <Sparkles size={13} color={colors.primary} />
                  <Text style={[styles.quickDemoLabel, { color: colors.textSecondary }]}>
                    झटपट 1-Tap डेमो पोर्टल्स (सर्व वापरकर्ते)
                  </Text>
                </View>
                <View style={styles.quickDemoRow}>
                  <TouchableOpacity
                    style={[styles.quickDemoBtn, { backgroundColor: colors.infoBg, borderColor: colors.border }]}
                    onPress={() => handleQuickDemo('AGENT')}
                    disabled={loading}
                    activeOpacity={0.78}
                  >
                    <Briefcase size={15} color={colors.primaryDark} />
                    <Text style={[styles.quickDemoBtnText, { color: colors.primaryDark }]}>पिग्मी अ‍ॅप</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.quickDemoBtn, { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' }]}
                    onPress={() => handleQuickDemo('ADMIN')}
                    disabled={loading}
                    activeOpacity={0.78}
                  >
                    <UserCheck size={15} color="#B45309" />
                    <Text style={[styles.quickDemoBtnText, { color: '#B45309' }]}>मॅनेजर अ‍ॅप</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.quickDemoBtn, { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }]}
                    onPress={() => handleQuickDemo('CUSTOMER')}
                    disabled={loading}
                    activeOpacity={0.78}
                  >
                    <Users size={15} color="#047857" />
                    <Text style={[styles.quickDemoBtnText, { color: '#047857' }]}>खातेदार अ‍ॅप</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {!isDemo && selectedPortal === 'CUSTOMER' && (
              <TouchableOpacity
                style={styles.toggleSetupBtn}
                onPress={() => {
                  triggerLightHaptic();
                  setCustomerSetupMode((p) => !p);
                  setError('');
                }}
              >
                <Text style={[styles.toggleSetupText, { color: colors.primary }]}>
                  {customerSetupMode
                    ? 'आधीच mPIN सेट आहे? परत लॉगिनवर जा'
                    : 'प्रथमच लॉगिन? मोबाईल + CIF ने तात्पुरता mPIN सेट करा'}
                </Text>
              </TouchableOpacity>
            )}

            <View style={styles.securityNoteRow}>
              <ShieldCheck size={14} color={colors.success} />
              <Text style={[styles.securityNoteText, { color: colors.textMuted }]}>
                {IS_SALES_DEMO_BUILD
                  ? 'Offline-Ready Sales Demo • सर्व पोर्टल्स १-टॅपमध्ये उपलब्ध'
                  : isDemo
                  ? 'Demo Mode Active • Live Server साठी वर DEMO वर टॅप करा'
                  : '256-bit Encrypted CBS Session • Device Protected'}
              </Text>
            </View>
          </View>

          <Text style={[styles.footerText, { color: colors.textMuted }]}>
            MindSpace SmartBanking Suite • v1.0.1
          </Text>
        </View>
      </ScrollView>

      {/* Custom Client Sanstha Name Modal (Sales Demo Personalization) */}
      <Modal
        visible={showNameModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowNameModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>क्लायंट पतसंस्थेचे नाव</Text>
                <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>
                  हे नाव अ‍ॅप हेडर, डिजिटल पावती आणि WhatsApp मेसेजवर दिसेल
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { backgroundColor: colors.surfaceMuted }]}
                onPress={() => setShowNameModal(false)}
              >
                <X size={17} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <TextInput
              style={[
                styles.modalInput,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.primary, color: colors.text },
              ]}
              value={customNameInput}
              onChangeText={setCustomNameInput}
              placeholder="उदा. श्री छत्रपती नागरी सहकारी पतसंस्था"
              placeholderTextColor={colors.textMuted}
              autoFocus
            />

            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={[styles.modalResetBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
                onPress={handleResetSansthaName}
              >
                <RotateCcw size={14} color={colors.textSecondary} />
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.textSecondary }}>डिफॉल्ट</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSaveBtn, { backgroundColor: colors.primaryDark }]}
                onPress={handleSaveCustomSanstha}
              >
                <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#FFFFFF' }}>नाव सेव्ह करा</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Multi-Sanstha Society Selector Modal (Live CBS Mode) */}
      <Modal
        visible={showSansthaModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowSansthaModal(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border, maxHeight: '80%' }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>तुमची पतसंस्था निवडा</Text>
                <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 2 }}>
                  संस्था कोड किंवा नावाने शोधा — निवडलेली संस्था सेव्ह राहील
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.modalCloseBtn, { backgroundColor: colors.surfaceMuted }]}
                onPress={() => setShowSansthaModal(false)}
              >
                <X size={17} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View
              style={[
                styles.sansthaSearchBox,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
              ]}
            >
              <Search size={15} color={colors.textMuted} />
              <TextInput
                style={{ flex: 1, fontSize: 13.5, fontWeight: '600', color: colors.text }}
                value={sansthaSearch}
                onChangeText={setSansthaSearch}
                placeholder="संस्था नाव किंवा कोड (उदा. BAMB01)"
                placeholderTextColor={colors.textMuted}
                autoCorrect={false}
              />
              {sansthaSearch.length > 0 && (
                <TouchableOpacity onPress={() => setSansthaSearch('')}>
                  <X size={15} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>

            <ScrollView style={{ maxHeight: 280 }} showsVerticalScrollIndicator={false}>
              {filteredSansthas.map((item) => {
                const isSelected = selectedSanstha === item.key;
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={[
                      styles.sansthaOptionRow,
                      {
                        backgroundColor: isSelected ? colors.infoBg : colors.surfaceMuted,
                        borderColor: isSelected ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => handlePickSanstha(item.key)}
                    activeOpacity={0.8}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: colors.text }}>
                          {item.name}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                        कोड: {item.code} • {item.city}
                      </Text>
                    </View>
                    {isSelected && <CheckCircle2 size={18} color={colors.primaryDark} />}
                  </TouchableOpacity>
                );
              })}
              {filteredSansthas.length === 0 && (
                <Text style={{ textAlign: 'center', color: colors.textMuted, paddingVertical: 20, fontSize: 13 }}>
                  संस्था आढळली नाही.
                </Text>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  headerSection: {
    paddingTop: 18,
    paddingBottom: 68,
    paddingHorizontal: 20,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
  },
  decCircle1: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255,255,255,0.06)',
    top: -60,
    right: -40,
  },
  decCircle2: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(255,255,255,0.05)',
    bottom: -20,
    left: -30,
  },
  topUtilityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 22,
  },
  utilityBtns: {
    flexDirection: 'row',
    gap: 7,
  },
  utilityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  utilityBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  brandBlock: {
    alignItems: 'center',
  },
  emblemOuter: {
    width: 70,
    height: 70,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.32)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  bankTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  bankSub: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 4,
    textAlign: 'center',
  },
  cardWrap: {
    paddingHorizontal: 18,
    marginTop: -40,
    paddingBottom: 28,
  },
  card: {
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 18,
    elevation: 6,
  },
  roleSwitch: {
    flexDirection: 'row',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 4,
    gap: 4,
    marginBottom: 16,
  },
  roleTab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  roleTabText: {
    fontSize: 12,
    fontWeight: '800',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  signInTitle: {
    fontSize: 18.5,
    fontWeight: '800',
  },
  signInSub: {
    fontSize: 12.5,
    marginTop: 3,
    marginBottom: 14,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  inputField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    height: 48,
    marginBottom: 11,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  submitShadow: {
    marginTop: 4,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    elevation: 4,
  },
  submitBtn: {
    height: 50,
    borderRadius: RADIUS.md,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  quickDemoBlock: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.25)',
  },
  quickDemoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginBottom: 10,
  },
  quickDemoLabel: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  quickDemoRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickDemoBtn: {
    flex: 1,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  quickDemoBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  toggleSetupBtn: {
    marginTop: 14,
    alignItems: 'center',
    paddingVertical: 4,
  },
  toggleSetupText: {
    fontSize: 12.5,
    fontWeight: '700',
    textDecorationLine: 'underline',
    textAlign: 'center',
  },
  securityNoteRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
  },
  securityNoteText: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  footerText: {
    textAlign: 'center',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 20,
  },
  customNamePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.45)',
  },
  customNamePillText: {
    color: '#FEF3C7',
    fontSize: 11,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalInput: {
    borderWidth: 1.5,
    borderRadius: RADIUS.md,
    paddingHorizontal: 13,
    height: 48,
    fontSize: 14.5,
    fontWeight: '700',
    marginBottom: 14,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modalResetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  modalSaveBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: RADIUS.md,
  },
  sansthaSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 11,
    height: 42,
    marginBottom: 10,
  },
  sansthaOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.2,
    borderRadius: RADIUS.md,
    padding: 12,
    marginBottom: 8,
  },
});
