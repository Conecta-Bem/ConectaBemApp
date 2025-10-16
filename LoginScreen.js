import React, { useState } from "react";
import { View, TextInput, Text, TouchableOpacity, StyleSheet, Image } from "react-native";
import { supabase } from "./lib/supabase";

// 1. IMPORTAÇÃO DO LOGO
const Logo = require("./assets/logo2.png");

export default function LoginScreen({ navigation }) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  async function login() {
    if (!email || !senha) {
      setMsg("Preencha todos os campos.");
      return;
    }

    setLoading(true);
    setMsg("");

    const { data: userData, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password: senha,
    });

    if (authError) {
      setMsg(authError.message);
      setLoading(false);
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userData.user.id)
      .maybeSingle();

    if (profileError || !profile) {
      setMsg("Erro ao carregar perfil.");
      setLoading(false);
      return;
    }

    switch (profile.type) {
      case "Usuario":
      case "Voluntario":
        navigation.replace("HomeTabs", { profile });
        break;
      case "ONG":
        navigation.replace("HomeTabs", { profile });
        break;
      default:
        setMsg("Tipo de usuário desconhecido.");
        break;
    }

    setLoading(false);
  }

  return (
    <View style={styles.container}>
      <Image source={Logo} style={styles.logo} resizeMode="contain" />
      
      <Text style={styles.title}>Bem-vindo!</Text>

      <TextInput
        style={styles.input}
        placeholder="Digite seu e-mail"
        placeholderTextColor="#aaa"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
      />

      <TextInput
        style={styles.input}
        placeholder="Digite sua senha"
        placeholderTextColor="#aaa"
        value={senha}
        onChangeText={setSenha}
        secureTextEntry
      />

      <TouchableOpacity
        style={[styles.button, loading && { opacity: 0.7 }]}
        onPress={login}
        disabled={loading}
      >
        <Text style={styles.buttonText}>{loading ? "Entrando..." : "Entrar"}</Text>
      </TouchableOpacity>

      {msg ? <Text style={styles.msg}>{msg}</Text> : null}

      <TouchableOpacity
        style={[styles.button, styles.secondaryButton]}
        onPress={() => navigation.navigate("CadastroScreen")}
      >
        <Text style={styles.secondaryButtonText}>Cadastrar-se</Text>
      </TouchableOpacity>

      <TouchableOpacity onPress={() => navigation.navigate("EsqueceuSenha")}>
        <Text style={styles.forgotText}>Esqueceu sua senha?</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, justifyContent: "center", backgroundColor: "#fff" },
  logo: { width: 150, height: 150, alignSelf: 'center', marginBottom: 20, marginTop: -50 }, // ESTILO NOVO
  title: { fontSize: 28, fontWeight: "600", marginBottom: 30, textAlign: "center", color: "#333" },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 12, marginBottom: 15, padding: 12, fontSize: 16, backgroundColor: "#f9f9f9" },
  button: { backgroundColor: "#5cc6ba", padding: 15, borderRadius: 12, alignItems: "center", marginBottom: 15 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  secondaryButton: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#5cc6ba" },
  secondaryButtonText: { color: "#5cc6ba", fontSize: 16, fontWeight: "600" },
  msg: { textAlign: "center", marginVertical: 10, color: "red" },
  forgotText: { textAlign: "center", color: "#5cc6ba", marginTop: 10 },
});