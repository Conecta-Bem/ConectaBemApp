import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  Image,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { supabase } from "../lib/supabase"; // Verifique se o caminho está correto

// Para ONGs, os filtros seriam baseados em habilidades de voluntários, por exemplo.
// Como não temos essa coluna, vamos focar na busca por nome por enquanto.
// Você pode adicionar um campo 'habilidades' no perfil do voluntário e filtrar por ele no futuro.
const filtros = ["TODOS"]; 

export default function HomeScreenOng() {
  const navigation = useNavigation();
  const [searchText, setSearchText] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("TODOS");
  const [voluntarios, setVoluntarios] = useState([]);
  const [loading, setLoading] = useState(false);

  // Função para buscar os voluntários no banco de dados
  const fetchVoluntarios = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from("profiles")
        .select(`id, name, avatar_url, bio`)
        .eq("type", "Voluntario"); // <<< MUDANÇA IMPORTANTE: Buscando 'Voluntario'

      // Aplica filtro de busca por nome
      if (searchText.trim() !== "") {
        query = query.ilike("name", `%${searchText.trim()}%`);
      }

      // Lógica de filtro de categoria (desativada por enquanto)
      // if (selectedFilter !== "TODOS") {
      //   // Aqui você filtraria por uma coluna como 'habilidades', se existisse
      //   // query = query.eq("habilidades", selectedFilter);
      // }

      const { data, error } = await query;

      if (error) {
        throw error;
      }
      
      setVoluntarios(data || []);

    } catch (error) {
      console.error("Erro ao buscar voluntários:", error.message);
    } finally {
      setLoading(false);
    }
  }, [searchText, selectedFilter]);

  useEffect(() => {
    fetchVoluntarios();
  }, [fetchVoluntarios]);

  // Função que renderiza cada card de voluntário
  const renderVolunteerCard = ({ item }) => (
    <TouchableOpacity 
      style={styles.card}
      // NAVEGAÇÃO CORRIGIDA: Navega para a tela de perfil do voluntário
      onPress={() => navigation.navigate('VolunteerProfile', { volunteerId: item.id })}
    >
      <Image
        source={item.avatar_url ? { uri: item.avatar_url } : require("../assets/logo.png")}
        style={styles.cardImage}
      />
      <View style={styles.overlay}>
        <Text style={styles.cardText}>{item.name}</Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      {/* --- HEADER --- */}
      <View style={styles.header}>
        <Image source={require("../assets/logo.png")} style={styles.logo} />
      </View>
      <Text style={styles.subtitle}>
        O voluntário que você busca está a um clique de distância.
      </Text>

      {/* --- BARRA DE BUSCA --- */}
      <View style={styles.searchContainer}>
        <Ionicons name="search" size={20} color="#555" />
        <TextInput
          placeholder="Buscar voluntário por nome"
          style={styles.searchInput}
          value={searchText}
          onChangeText={setSearchText}
        />
      </View>

      {/* --- FILTROS (Simplificado) --- */}
      <View style={styles.filters}>
        {filtros.map((f) => (
          <TouchableOpacity
            key={f}
            style={[ styles.filterButton, selectedFilter === f && styles.filterSelected ]}
            onPress={() => setSelectedFilter(f)}
          >
            <Text style={[ styles.filterText, selectedFilter === f && styles.filterTextSelected ]}>
              {f}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* --- LISTA DE VOLUNTÁRIOS --- */}
      {loading ? (
        <ActivityIndicator size="large" color="#5cc6ba" style={{ marginTop: 20 }}/>
      ) : (
        <FlatList
          data={voluntarios}
          keyExtractor={(item) => item.id}
          renderItem={renderVolunteerCard}
          numColumns={2} // Duas colunas para um layout de grid
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.emptyText}>Nenhum voluntário encontrado.</Text>}
        />
      )}
    </Viw>
  );
}

// ESTILOS ATUALIZADOS para cards quadrados, como pediram antes
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff", paddingHorizontal: 20, paddingTop: 1 },
  header: { alignItems: "center", marginBottom: 1 },
  logo: { width: 180, height: 160, resizeMode: "contain" },
  subtitle: { color: "#333", fontSize: 16, textAlign: "center", lineHeight: 22, marginBottom: 15 },
  searchContainer: { flexDirection: "row", alignItems: "center", backgroundColor: "#f0f0f0", borderRadius: 30, paddingHorizontal: 15, paddingVertical: 10, marginBottom: 20, borderWidth: 1, borderColor: '#e0e0e0' },
  searchInput: { flex: 1, paddingHorizontal: 10, fontSize: 16, color: "#333" },
  filters: { flexDirection: "row", justifyContent: "center", marginBottom: 15 },
  filterButton: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 25, backgroundColor: "#eee", margin: 5 },
  filterSelected: { backgroundColor: "#5cc6ba" }, // Cor verde-água para ONGs
  filterText: { color: "#333", fontWeight: "500", fontSize: 14 },
  filterTextSelected: { color: "#fff", fontWeight: "700" },
  list: { paddingBottom: 20 },
  emptyText: { textAlign: 'center', marginTop: 50, fontSize: 16, color: '#888' },
  
  // Estilos dos cards (substituindo os circulares)
  card: {
    flex: 1 / 2,
    aspectRatio: 1,
    margin: 8,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#fff",
    elevation: 4,
  },
  cardImage: {
    width: "100%",
    height: "100%",
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.3)",
    padding: 8,
  },
  cardText: {
    color: "#fff",
    fontWeight: "bold",
    textAlign: "center",
    fontSize: 14,
  },
});