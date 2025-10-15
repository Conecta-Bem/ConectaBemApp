import React, { useState } from "react";
import { View, TextInput, Text, TouchableOpacity, StyleSheet, Alert } from "react-native";
import { supabase } from "./lib/supabase";
import { Picker } from "@react-native-picker/picker";

export default function CadastroScreen({ navigation }) {
    const [email, setEmail] = useState("");
    const [senha, setSenha] = useState("");
    const [nome, setNome] = useState("");
    const [tipo, setTipo] = useState("Usuario");
    const [msg, setMsg] = useState("");

    // O avatar padrao será usado quando o usuário não tiver um definido
    const DEFAULT_AVATAR_URL = "https://via.placeholder.com/150";

    // Funções de imagem removidas, pois a foto será pedida na tela de perfil.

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
            // Em caso de falha de autenticação (ex: senha fraca), não continuamos.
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
                        avatar_url: DEFAULT_AVATAR_URL, // Define URL padrão ou null
                    },
                ]);

                setMsg("Cadastro feito com sucesso!");
                // Redireciona o usuário (goBack é geralmente para voltar à tela anterior, que seria LoginScreen)
                navigation.goBack(); 
            } catch (profileError) {
                // Se a inserção do perfil falhar, logamos o erro.
                console.error("Erro ao inserir perfil:", profileError);
                setMsg("Cadastro feito, mas falha ao salvar perfil. Faça login.");
                // Opcional: Aqui você pode querer deletar o usuário criado no auth se a inserção do perfil for crítica.
            }
        }
    }

    return (
        <View style={styles.container}>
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
                    <Picker.Item label="Usuário Comum" value="Usuario" />
                    <Picker.Item label="ONG" value="ONG" />
                    <Picker.Item label="Voluntário" value="Voluntario" />
                </Picker>
            </View>

            {/* Componentes de foto removidos */}

            <TouchableOpacity style={styles.button} onPress={registrar}>
                <Text style={styles.buttonText}>Registrar</Text>
            </TouchableOpacity>

            <Text style={[styles.msg, { color: msg.includes('sucesso') ? 'green' : 'red' }]}>{msg}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, padding: 20, justifyContent: "center", backgroundColor: "#fff" },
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