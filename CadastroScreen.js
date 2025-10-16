import React, { useState } from "react";
import { View, TextInput, Text, TouchableOpacity, StyleSheet, Alert, Image } from "react-native";
import { supabase } from "./lib/supabase";
import { Picker } from "@react-native-picker/picker";

// 1. Importação do Logo
const Logo = require("./assets/logo2.png");

export default function CadastroScreen({ navigation }) {
    const [email, setEmail] = useState("");
    const [senha, setSenha] = useState("");
    const [nome, setNome] = useState("");
    const [tipo, setTipo] = useState("ONG"); // Definido como "ONG" por padrão
    const [msg, setMsg] = useState("");

    // O avatar padrao será usado quando o usuário não tiver um definido
    const DEFAULT_AVATAR_URL = "https://via.placeholder.com/150";

    async function registrar() {
        if (!nome || !email || !senha) {
            setMsg("Todos os campos de texto são obrigatórios.");
            return;
        }

        const { data: authData, error: authError } = await supabase.auth.signUp({
            email,
            password: senha,
        });

        if (authError) {
            setMsg(authError.message);
            return;
        }

        const user = authData.user;
        if (user) {
            try {
                // Insere os dados do perfil, definindo avatar_url como nulo ou o padrão.
                await supabase.from("profiles").insert([
                    {
                        id: user.id,
                        name: nome,
                        type: tipo,
                        avatar_url: DEFAULT_AVATAR_URL, // Define URL padrão
                    },
                ]);

                setMsg("Cadastro feito com sucesso!");
                navigation.goBack(); 
            } catch (profileError) {
                console.error("Erro ao inserir perfil:", profileError);
                setMsg("Cadastro feito, mas falha ao salvar perfil. Faça login.");
            }
        }
    }

    return (
        <View style={styles.container}>
            
            {/* 2. COMPONENTE DE IMAGEM DO LOGO */}
            <Image source={Logo} style={styles.logo} resizeMode="contain" />
            
            <Text style={styles.title}>Crie sua conta</Text>

            <TextInput
                style={styles.input}
                placeholder="Nome completo"
                placeholderTextColor="#aaa"
                value={nome}
                onChangeText={setNome}
            />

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

            <View style={styles.pickerContainer}>
                <Picker
                    selectedValue={tipo}
                    onValueChange={(itemValue) => setTipo(itemValue)}
                    style={styles.picker}
                >
                    <Picker.Item label="ONG" value="ONG" />
                    <Picker.Item label="Voluntário" value="Voluntario" />
                </Picker>
            </View>

            <TouchableOpacity style={styles.button} onPress={registrar}>
                <Text style={styles.buttonText}>Registrar</Text>
            </TouchableOpacity>

            <Text style={[styles.msg, { color: msg.includes('sucesso') ? 'green' : 'red' }]}>{msg}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, padding: 20, justifyContent: "center", backgroundColor: "#fff" },
    logo: { 
        width: 150, 
        height: 150, 
        alignSelf: 'center', 
        marginBottom: 10, 
        marginTop: -50 // Ajuste para centralizar melhor na tela
    },
    title: { fontSize: 26, fontWeight: "600", marginBottom: 25, textAlign: "center", color: "#333" },
    input: {
        borderWidth: 1,
        borderColor: "#ddd",
        borderRadius: 12,
        marginBottom: 15,
        padding: 12,
        fontSize: 16,
        backgroundColor: "#f9f9f9",
    },
    pickerContainer: {
        borderWidth: 1,
        borderColor: "#ddd",
        borderRadius: 12,
        marginBottom: 15,
        overflow: "hidden",
        backgroundColor: "#f9f9f9",
    },
    picker: { height: 50 },
    button: {
        backgroundColor: "#5cc6ba",
        padding: 15,
        borderRadius: 12,
        alignItems: "center",
        marginBottom: 15,
    },
    buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
    msg: { textAlign: "center", marginTop: 15, color: "green" },
});