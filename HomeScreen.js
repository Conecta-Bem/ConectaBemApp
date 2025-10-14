import React, { useState } from "react";
import {
  View,
  Text,
  Image,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  FlatList,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

const categorias = [
  { id: "1", nome: "Educação", img: require("./assets/logo.png") },
  { id: "2", nome: "Saúde", img: require("./assets/logo.png") },
  { id: "3", nome: "Animais", img: require("./assets/logo.png") },
  { id: "4", nome: "Meio Ambiente", img: require("./assets/logo.png") },
  { id: "5", nome: "Direitos Humanos", img: require("./assets/logo.png") },
  { id: "6", nome: "Combate à Pobreza", img: require("./assets/logo.png") },
  { id: "7", nome: "Cultura e Arte", img: require("./assets/logo.png") },
  { id: "8", nome: "Idosos", img: require("./assets/logo.png") },
  { id: "9", nome: "Refugiados e Migrantes", img: require("./assets/logo.png") },
];

export default function HomeScreen() {
  const [selectedFilter, setSelectedFilter] = useState("ALL");

  const renderItem = ({ item }) => (
    <TouchableOpacity style={styles.card}>
      <Image source={item.img} style={styles.cardImage} />
      <View style={styles.overlay}>
        <Text style={styles.cardText}>{item.nome}</Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      {/* Header com logo e avatar */}
      <View style={styles.header}>
        <Image source={require("./assets/logo.png")} style={styles.logo} />
        <Image
          source={require("./assets/logo.png")}
          style={styles.avatar}
        />
      </View>

      {/* Texto de boas-vindas */}
      <Text style={styles.subtitle}>
        A ONG que você busca está a um clique de distância.
      </Text>

      {/* Barra de busca */}
      <View style={styles.searchContainer}>
        <Ionicons name="search" size={20} color="#555" style={{ marginLeft: 8 }} />
        <TextInput
          placeholder="Search"
          style={styles.searchInput}
        />
        <TouchableOpacity>
          <Ionicons name="options" size={22} color="#555" style={{ marginRight: 8 }} />
        </TouchableOpacity>
      </View>

      {/* Filtros */}
      <View style={styles.filters}>
        {["ALL", "Crianças", "Animais", "Mulheres"].map((f) => (
          <TouchableOpacity
            key={f}
            style={[
              styles.filterButton,
              selectedFilter === f && styles.filterSelected,
            ]}
            onPress={() => setSelectedFilter(f)}
          >
            <Text
              style={[
                styles.filterText,
                selectedFilter === f && styles.filterTextSelected,
              ]}
            >
              {f}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Lista de categorias */}
      <FlatList
        data={categorias}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        numColumns={3}
        contentContainerStyle={styles.list}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff", padding: 15 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  logo: { width: 120, height: 40, resizeMode: "contain" },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  subtitle: { marginVertical: 10, color: "#333", fontSize: 14 },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f0f0f0",
    borderRadius: 10,
    marginVertical: 10,
  },
  searchInput: { flex: 1, padding: 8 },
  filters: { flexDirection: "row", marginVertical: 10 },
  filterButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: "#eee",
    marginRight: 8,
  },
  filterSelected: { backgroundColor: "#5cc6ba" },
  filterText: { color: "#333" },
  filterTextSelected: { color: "#fff", fontWeight: "bold" },
  list: { paddingVertical: 10 },
  card: { flex: 1 / 3, margin: 5, borderRadius: 50, overflow: "hidden" },
  cardImage: { width: 100, height: 100, borderRadius: 50 },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.3)",
    borderRadius: 50,
  },
  cardText: { color: "#fff", fontWeight: "bold", textAlign: "center" },
});
