import { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { router, useLocalSearchParams } from 'expo-router';
import { auth } from '../../services/firebase';
import { requestOtp, verifyOtpCode } from '../../services/otp';
import Colors from '../../constants/colors';

const RESEND_COOLDOWN_SECONDS = 60;

export default function VerifyPhoneScreen() {
  const { phone } = useLocalSearchParams();
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [sentOnce, setSentOnce] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const sentOnMount = useRef(false);

  useEffect(() => {
    if (sentOnMount.current) return;
    sentOnMount.current = true;
    handleSend();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function handleSend() {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setSending(true);
    setError('');
    try {
      await requestOtp(uid, phone);
      setSentOnce(true);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (e) {
      setError(e.message || 'Could not send the verification code.');
    } finally {
      setSending(false);
    }
  }

  async function handleVerify() {
    if (!code.trim()) {
      setError('Please enter the code we sent you.');
      return;
    }
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setVerifying(true);
    setError('');
    try {
      await verifyOtpCode(uid, code.trim());
      setDone(true);
    } catch (e) {
      setError(e.message || 'Could not verify that code.');
    } finally {
      setVerifying(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Verify Your Phone</Text>
        <Text style={styles.headerSub}>So officials can reliably reach you about your reports</Text>
      </View>

      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        enableOnAndroid
        extraScrollHeight={20}
      >
        {done ? (
          <View style={styles.successBox}>
            <View style={styles.successIconCircle}>
              <Text style={styles.successIcon}>✅</Text>
            </View>
            <Text style={styles.successTitle}>Phone verified</Text>
            <Text style={styles.successText}>
              Your contact number has been confirmed. You're all set.
            </Text>
            <TouchableOpacity
              style={styles.button}
              onPress={() => router.replace('/(tabs)')}
            >
              <Text style={styles.buttonText}>Continue</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <Text style={styles.intro}>
              {sentOnce
                ? `We sent a 6-digit code by SMS to ${phone}. Enter it below.`
                : 'Sending a verification code to your phone...'}
            </Text>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Text style={styles.label}>Verification Code</Text>
            <TextInput
              style={styles.input}
              placeholder="6-digit code"
              placeholderTextColor={Colors.textGray}
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              maxLength={6}
            />

            <TouchableOpacity
              style={[styles.button, verifying && styles.buttonDisabled]}
              onPress={handleVerify}
              disabled={verifying}
            >
              <Text style={styles.buttonText}>{verifying ? 'Verifying...' : 'Verify'}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={handleSend}
              disabled={sending || cooldown > 0}
            >
              <Text style={[styles.secondaryBtnText, (sending || cooldown > 0) && styles.secondaryBtnTextDisabled]}>
                {sending ? 'Sending...' : cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => router.replace('/(tabs)')}
            >
              <Text style={styles.skipText}>Skip for now</Text>
            </TouchableOpacity>
          </>
        )}
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.white },
  header: {
    backgroundColor: Colors.primary,
    paddingTop: 52,
    paddingBottom: 24,
    paddingHorizontal: 20,
  },
  headerTitle: { fontSize: 20, fontWeight: '800', color: Colors.white },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.75)', marginTop: 4 },
  scroll: { flexGrow: 1, padding: 28, paddingBottom: 150 },
  intro: { fontSize: 13, color: Colors.textGray, lineHeight: 19, marginBottom: 20 },
  label: { fontSize: 13, fontWeight: '600', color: Colors.textDark, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 13,
    fontSize: 18,
    letterSpacing: 4,
    textAlign: 'center',
    color: Colors.textDark,
    marginBottom: 20,
    backgroundColor: Colors.background,
  },
  button: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 24,
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: Colors.white, fontSize: 16, fontWeight: '700' },
  error: { color: Colors.danger, fontSize: 13, marginBottom: 12 },
  secondaryBtn: { marginTop: 18, alignItems: 'center' },
  secondaryBtnText: { color: Colors.primary, fontSize: 14, fontWeight: '600' },
  secondaryBtnTextDisabled: { color: Colors.textGray },
  skipText: { color: Colors.textGray, fontSize: 13, fontWeight: '600' },
  successBox: { alignItems: 'center', paddingTop: 20 },
  successIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  successIcon: { fontSize: 32 },
  successTitle: { fontSize: 18, fontWeight: '800', color: Colors.textDark, marginBottom: 10 },
  successText: { fontSize: 13, color: Colors.textGray, textAlign: 'center', lineHeight: 20, marginBottom: 28 },
});
