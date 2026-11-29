import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { requestPasswordReset } from '../../src/api/client';
import { Button, ErrorText, Field, Input } from '../../src/components';
import { colors, fonts, fontSize } from '../../src/theme';
import { isValidEmail, normalizeEmail } from '../../src/validation';
import { PawMark } from '../../src/petVisuals';
import { authStyles as styles } from './login';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit() {
    const normalized = normalizeEmail(email);
    if (!isValidEmail(normalized)) { setError('Enter a valid email address'); return; }
    setBusy(true);
    setError(null);
    try {
      await requestPasswordReset(normalized);
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.logoRow}><PawMark size={34} /><Text style={styles.logo}>PETLIFE</Text></View>
        {sent ? (
          <View>
            <Text style={styles.title} accessibilityRole="header">Check your inbox</Text>
            <Text style={styles.sub}>
              If {normalizeEmail(email)} is registered, a reset link is on its way. It expires in 30 minutes.
            </Text>
            <Text style={s.hint}>
              Open the link from the email to choose a new password. On mobile you can copy the token from the link
              and paste it on the reset screen.
            </Text>
            <Link href="/(auth)/reset-password" style={styles.link}>Have the token? <Text style={styles.linkBold}>Reset password</Text></Link>
            <Link href="/(auth)/login" style={styles.link}>Back to <Text style={styles.linkBold}>sign in</Text></Link>
          </View>
        ) : (
          <View>
            <Text style={styles.title} accessibilityRole="header">Forgot your password?</Text>
            <Text style={styles.sub}>Enter your account email and we'll send you a link to choose a new one.</Text>
            <View style={styles.form}>
              <Field label="Email"><Input value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" /></Field>
              <ErrorText message={error} />
              <Button label={busy ? 'Please wait…' : 'Send reset link'} onPress={submit} disabled={busy} />
            </View>
            <Link href="/(auth)/login" style={styles.link}>Remembered it? <Text style={styles.linkBold}>Sign in</Text></Link>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  hint: { color: colors.muted, fontSize: fontSize.caption, fontFamily: fonts.w600, marginBottom: 12 },
});
