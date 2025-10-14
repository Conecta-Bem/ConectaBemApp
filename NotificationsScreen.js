import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "./lib/supabase";
import { formatDistanceToNowStrict } from "date-fns";
import { ptBR } from "date-fns/locale";

export default function NotificationsScreen({ navigation }) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);

  // ✅ Buscar usuário logado
  const fetchUser = async () => {
    const { data } = await supabase.auth.getUser();
    setCurrentUser(data?.user);
  };

  // ✅ Buscar notificações com JOIN correto
  const fetchNotifications = async () => {
    if (!currentUser) return;

    const { data, error } = await supabase
      .from("notifications")
      .select(`
        id,
        user_id,
        sender_id,
        type,
        message,
        is_read,
        created_at,
        sender:sender_id ( name, avatar_url )
      `)
      .eq("user_id", currentUser.id)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Erro ao buscar notificações:", error);
      Alert.alert("Erro", "Não foi possível carregar as notificações.");
    } else {
      setNotifications(data);
    }
    setLoading(false);
  };

  // ✅ Marcar como lida
  const markAsRead = async (id) => {
    await supabase.from("notifications").update({ is_read: true }).eq("id", id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
  };

  // ✅ Inicialização
  useEffect(() => {
    fetchUser();
  }, []);

  useEffect(() => {
    if (currentUser) fetchNotifications();
  }, [currentUser]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#5cc6ba" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Notificações</Text>
        <TouchableOpacity onPress={() => fetchNotifications()}>
          <Ionicons name="refresh" size={24} color="#333" />
        </TouchableOpacity>
      </View>

      {/* Lista */}
      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id.toString()}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[styles.notificationItem, item.is_read && styles.read]}
            onPress={() => markAsRead(item.id)}
          >
            <Image
              source={{
                uri: item.sender?.avatar_url || "https://i.pravatar.cc/100",
              }}
              style={styles.avatar}
            />

            <View style={styles.textContainer}>
              <Text style={styles.notificationText}>
                <Text style={styles.bold}>
                  {item.sender?.name || "Alguém"}{" "}
                </Text>
                {item.type === "like" && "curtiu seu post ❤️"}
                {item.type === "comment" && "comentou no seu post 💬"}
                {item.type === "follow" && "começou a te seguir 🤝"}
                {item.type === "system" && item.message}
              </Text>
              <Text style={styles.time}>
                {formatDistanceToNowStrict(new Date(item.created_at), {
                  locale: ptBR,
                  addSuffix: true,
                })}
              </Text>
            </View>

            {!item.is_read && <View style={styles.unreadDot} />}
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={styles.center}>
            <Text style={styles.emptyText}>Você não tem notificações 😴</Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 50,
    paddingHorizontal: 20,
    paddingBottom: 15,
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  headerTitle: { fontSize: 22, fontWeight: "bold", color: "#5cc6ba" },
  notificationItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
    backgroundColor: "#fff",
  },
  read: { backgroundColor: "#f4f4f4" },
  avatar: {
    width: 45,
    height: 45,
    borderRadius: 22.5,
    marginRight: 10,
  },
  textContainer: { flex: 1 },
  notificationText: { color: "#333", fontSize: 15 },
  bold: { fontWeight: "bold" },
  time: { color: "#999", fontSize: 12, marginTop: 3 },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#5cc6ba",
    marginLeft: 10,
  },
  emptyText: { color: "#888", fontSize: 16 },
});
