import React, { useState } from "react";
import { View, TextInput, Text, TouchableOpacity, Image, StyleSheet } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import { supabase } from "./lib/supabase";
import { Buffer } from "buffer";
import { Picker } from "@react-native-picker/picker";

export default function CadastroScreen({ navigation }) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState("Usuario");
  const [msg, setMsg] = useState("");
  const [image, setImage] = useState(null);

  async function pickImage() {
    const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!granted) {
      alert("Precisamos de acesso à galeria!");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled) {
      setImage(result.assets[0].uri);
    }
  }

  async function uploadImage(userId) {
    if (!image) return null;

    try {
      const filePath = `${userId}_${Date.now()}.jpg`;
      const base64 = await FileSystem.readAsStringAsync(image, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const arrayBuffer = Uint8Array.from(Buffer.from(base64, "base64"));

      const { error } = await supabase.storage
        .from("avatars")
        .upload(filePath, arrayBuffer, {
          contentType: "image/jpeg",
          upsert: true,
        });

      if (error) return null;

      const { data: publicData } = supabase.storage
        .from("avatars")
        .getPublicUrl(filePath);

      return publicData.publicUrl;
    } catch {
      return null;
    }
  }

  async function registrar() {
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
      const avatarUrl = await uploadImage(user.id);

      await supabase.from("profiles").insert([
        {
          id: user.id,
          name: nome,
          type: tipo,
          avatar_url: avatarUrl,
        },
      ]);

      setMsg("Cadastro feito com sucesso!");
      navigation.goBack();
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
          <Picker.Item label="Usuário" value="Usuario" />
          <Picker.Item label="ONG" value="ONG" />
          <Picker.Item label="Voluntário" value="Voluntario" />
        </Picker>
      </View>

      <TouchableOpacity style={styles.button} onPress={pickImage}>
        <Text style={styles.buttonText}>Escolher Foto</Text>
      </TouchableOpacity>
      {image && <Image source={{ uri: image }} style={styles.avatar} />}

      <TouchableOpacity style={styles.button} onPress={registrar}>
        <Text style={styles.buttonText}>Registrar</Text>
      </TouchableOpacity>

      <Text style={styles.msg}>{msg}</Text>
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
  avatar: { width: 100, height: 100, borderRadius: 50, alignSelf: "center", marginVertical: 15 },
  msg: { textAlign: "center", marginTop: 15, color: "green" },
});
