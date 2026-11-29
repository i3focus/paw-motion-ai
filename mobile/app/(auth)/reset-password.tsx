import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { resetPassword } from '../../src/api/client';
import { Button, ErrorText, Field, Input } from '../../src/components';
import { colors, fonts, fontSize } from '../../src/theme';
import { passwordIssues, PASSWORD_REQUIREMENTS } from '../../src/validation';
import { PawMark } from '../../src/petVisuals';
import { authStyles as styles } from './login';

/** Extracts the token either pasted in full-link form or as the bare token. */
function extractToken(input: string): string {
  const trimmed = input.trim();
  const fromLink = /[?&]token=([^&\s]+)/.exec(trimmed);
  return decodeURIComponent(fromLink?.[1] ?? trimmed);
}

export default function ResetPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string }>();
  const [tokenInput, setTokenInput] = useState(typeof params.token === 'string' ? params.token : '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    const token = extractToken(tokenInput);
    if (!token) { setError('Paste the reset link or token from your email'); return; }
    const missing = passwordIssues(password);
    if (missing.length > 0) { setError(`Password needs ${missing.join(', ')}`); return; }
    if (confirm !== password) { setError('Passwords do not match'); return; }
    setBusy(true);
    setError(null);
    try {
      await resetPassword(token, password);
      setDone(true);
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
        {done ? (
          <View>
            <Text style={styles.title} accessibilityRole="header">Password updated</Text>
            <Text style={styles.sub}>
              Your password was changed and all previous sessions were signed out.
              Sign in again with your new password.
            </Text>
            <Button label="Go to sign in" onPress={() => router.replace('/(auth)/login')} />
          </View>
        ) : (
          <View>
            <Text style={styles.title} accessibilityRole="header">Choose a new password</Text>
            <Text style={styles.sub}>Paste the reset link (or just the token) from the email we sent you.</Text>
            <View style={styles.form}>
              <Field label="Reset link or token"><Input value={tokenInput} onChangeText={setTokenInput} autoCapitalize="none" autoCorrect={false} multiline /></Field>
              <Field label="New password"><Input value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" /></Field>
              <Text style={s.hint}>{PASSWORD_REQUIREMENTS}</Text>
              <Field label="Confirm new password"><Input value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" /></Field>
              <ErrorText message={error} />
              <Button label={busy ? 'Please wait…' : 'Update password'} onPress={submit} disabled={busy} />
            </View>
            <Link href="/(auth)/forgot-password" style={styles.link}>Link expired? <Text style={styles.linkBold}>Request a new one</Text></Link>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  hint: { color: colors.muted, fontSize: fontSize.caption, fontFamily: fonts.w600, marginTop: -6, marginBottom: 8 },
});
