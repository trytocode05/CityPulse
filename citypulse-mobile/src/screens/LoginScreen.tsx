import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

export function LoginScreen({
  mode,
  loading,
  error,
  onModeChange,
  onSubmit,
}: {
  mode: "login" | "register";
  loading: boolean;
  error: string | null;
  onModeChange: (mode: "login" | "register") => void;
  onSubmit: (input: { fullName?: string; email: string; password: string }) => Promise<void>;
}) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.panel}>
          <Text style={styles.eyebrow}>CityPulse Di Động</Text>
          <Text style={styles.title}>Phản ánh sự cố đô thị nhanh với trợ lý AI</Text>
          <Text style={styles.subtitle}>
            Đăng nhập trên điện thoại, chụp ảnh hiện trường, để AI tự gợi ý loại sự cố và mức độ,
            sau đó gửi kèm tọa độ GPS chính xác.
          </Text>

          <View style={styles.segment}>
            <ModeButton
              active={mode === "login"}
              label="Đăng nhập"
              onPress={() => onModeChange("login")}
            />
            <ModeButton
              active={mode === "register"}
              label="Đăng ký"
              onPress={() => onModeChange("register")}
            />
          </View>

          {mode === "register" ? (
            <TextInput
              style={styles.input}
              value={fullName}
              onChangeText={setFullName}
              placeholder="Họ và tên"
              placeholderTextColor="#98a2b3"
            />
          ) : null}

          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="Địa chỉ email"
            placeholderTextColor="#98a2b3"
          />
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Mật khẩu"
            placeholderTextColor="#98a2b3"
          />

          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            style={[styles.primaryButton, loading ? styles.buttonDisabled : null]}
            onPress={() => void onSubmit({ fullName, email, password })}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fcfcfd" />
            ) : (
              <Text style={styles.primaryButtonText}>
                {mode === "login" ? "Đăng nhập" : "Tạo tài khoản"}
              </Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ModeButton({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={[styles.modeButton, active ? styles.modeButtonActive : null]} onPress={onPress}>
      <Text style={[styles.modeButtonText, active ? styles.modeButtonTextActive : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#f7f4ea",
  },
  content: {
    flexGrow: 1,
    padding: 24,
    justifyContent: "center",
  },
  panel: {
    backgroundColor: "#fffdf8",
    borderRadius: 24,
    padding: 20,
    gap: 14,
    borderWidth: 1,
    borderColor: "#ece7da",
  },
  eyebrow: {
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#0f766e",
    fontWeight: "800",
  },
  title: {
    fontSize: 26,
    lineHeight: 32,
    color: "#101828",
    fontWeight: "900",
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: "#475467",
  },
  segment: {
    flexDirection: "row",
    gap: 10,
  },
  modeButton: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d0d5dd",
  },
  modeButtonActive: {
    backgroundColor: "#0f766e",
    borderColor: "#0f766e",
  },
  modeButtonText: {
    fontWeight: "800",
    color: "#344054",
  },
  modeButtonTextActive: {
    color: "#f8fafc",
  },
  input: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d0d5dd",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: "#101828",
  },
  errorBanner: {
    backgroundColor: "#fef3f2",
    borderColor: "#fecdca",
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  errorText: {
    color: "#b42318",
    fontSize: 14,
    lineHeight: 20,
  },
  primaryButton: {
    marginTop: 4,
    backgroundColor: "#0f766e",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  primaryButtonText: {
    color: "#fcfcfd",
    fontWeight: "800",
    fontSize: 16,
  },
});
