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
import { supabase } from "./lib/supabase";

// Categorias para as ONGs
const ongCategories = ["TODAS", "Educação", "Saúde", "Animais", "Meio Ambiente"];
// Tipos de perfil para buscar
const profileTypes = ["ONG", "Voluntario"];

export default function PesquisaScreen() {
  const navigation = useNavigation();

  // --- ESTADOS ---
  const [searchType, setSearchType] = useState("ONG");
  const [searchText, setSearchText] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("TODAS");
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(false);

  // --- FUNÇÃO DE BUSCA ---
const fetchProfiles = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from("profiles")
        .select(`id, name, avatar_url, ong_category, type`)
        .eq("type", searchType);

      // Aplica filtro de categoria (botões de filtro) APENAS se estiver buscando por ONGs
      if (searchType === "ONG" && selectedFilter !== "TODAS") {
        query = query.eq("ong_category", selectedFilter);
      }

      // ✨ NOVA LÓGICA PARA A BARRA DE BUSCA ✨
      if (searchText.trim() !== "") {
        const searchTerm = `%${searchText.trim()}%`;
        
        if (searchType === 'ONG') {
          // Para ONGs, busca no nome OU na categoria
          query = query.or(`name.ilike.${searchTerm},ong_category.ilike.${searchTerm}`);
        } else {
          // Para Voluntários, busca apenas no nome
          query = query.ilike("name", searchTerm);
        }
      }

      const { data, error } = await query;

      if (error) {
        throw error;
      }

      setProfiles(data || []);

    } catch (error) {
      console.error("Erro ao buscar perfis:", error.message);
    } finally {
      setLoading(false);
    }
  }, [searchText, selectedFilter, searchType]);

  // Executa a busca quando o componente monta ou quando os filtros/tipo mudam
  useEffect(() => {
    fetchProfiles();
  }, [fetchProfiles]);
  
  // Reseta o filtro de categoria ao mudar o tipo de busca para 'Voluntario'
  useEffect(() => {
    if (searchType === 'Voluntario') {
      setSelectedFilter('TODAS');
    }
  }, [searchType]);


  // --- RENDERIZAÇÃO DO CARD ---
  const renderProfileCard = ({ item }) => (
  <TouchableOpacity
    style={styles.profileCard}
    // 👇 GARANTA QUE A NAVEGAÇÃO ESTÁ CORRETA 👇
    onPress={() => navigation.navigate('ProfileDetailScreen', { profileId: item.id })}
  >
    <Image
      source={item.avatar_url ? { uri: item.avatar_url } : require("./assets/logo.png")}
      style={styles.profileCardImage}
    />
    <View style={styles.profileCardOverlay}>
      <Text style={styles.profileCardText}>{item.name}</Text>
    </View>
  </TouchableOpacity>
);

  return (
    <View style={styles.container}>
      {/* --- HEADER --- */}
      <View style={styles.header}>
        <Image source={require("./assets/logo.png")} style={styles.logo} />
      </View>
      <Text style={styles.subtitle}>
        Encontre ONGs e voluntários para transformar o mundo.
      </Text>

      {/* --- SELETOR DE TIPO (ONG / VOLUNTÁRIO) --- */}
      <View style={styles.typeSelectorContainer}>
        {profileTypes.map((type) => (
          <TouchableOpacity
            key={type}
            style={[
              styles.typeButton,
              searchType === type && styles.typeButtonSelected,
            ]}
            onPress={() => setSearchType(type)}
          >
            <Text
              style={[
                styles.typeButtonText,
                searchType === type && styles.typeButtonTextSelected,
              ]}
            >
              {type === 'ONG' ? 'ONGs' : 'Voluntários'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* --- BARRA DE BUSCA --- */}
      <View style={styles.searchContainer}>
        <Ionicons name="search" size={20} color="#555" />
        <TextInput
          placeholder={`Buscar ${searchType === 'ONG' ? 'ONG' : 'Voluntário'} por nome`}
          style={styles.searchInput}
          value={searchText}
          onChangeText={setSearchText}
        />
      </View>
      
      {/* --- FILTROS DE CATEGORIA (APENAS PARA ONGS) --- */}
      {searchType === "ONG" && (
        <View style={styles.filters}>
          {ongCategories.map((f) => (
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
      )}

      {/* --- LISTA DE RESULTADOS --- */}
      {loading ? (
        <ActivityIndicator size="large" color="#5748a8" style={{ marginTop: 20 }}/>
      ) : (
        <FlatList
          data={profiles}
          keyExtractor={(item) => item.id}
          renderItem={renderProfileCard}
          numColumns={2}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              Nenhum(a) {searchType === 'ONG' ? 'ONG' : 'Voluntário(a)'} encontrado(a).
            </Text>
          }
        />
      )}
    </View>
  );
}

// --- ESTILOS ---
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#ffffffff", paddingHorizontal: 20, paddingTop: 1 },
  header: { alignItems: "center", marginBottom: 1 },
  logo: { width: 180, height: 160, resizeMode: "contain" },
  subtitle: { color: "#333", fontSize: 16, textAlign: "center", lineHeight: 22, marginBottom: 15 },
  typeSelectorContainer: { flexDirection: 'row', justifyContent: 'center', marginBottom: 15, backgroundColor: '#e0e0e0', borderRadius: 30, padding: 4 },
  typeButton: { flex: 1, paddingVertical: 10, borderRadius: 25 },
  typeButtonSelected: { backgroundColor: '#5748a8', elevation: 3 },
  typeButtonText: { textAlign: 'center', color: '#555', fontWeight: '600' },
  typeButtonTextSelected: { color: '#fff' },
  searchContainer: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 30, paddingHorizontal: 15, paddingVertical: 10, marginBottom: 15, elevation: 3 },
  searchInput: { flex: 1, paddingHorizontal: 10, fontSize: 16, color: "#333" },
  filters: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", marginBottom: 15 },
  filterButton: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: 25, backgroundColor: "#eee", margin: 5, elevation: 2 },
  filterSelected: { backgroundColor: "#5748a8" },
  filterText: { color: "#333", fontWeight: "500", fontSize: 14 },
  filterTextSelected: { color: "#fff", fontWeight: "700" },
  list: { paddingBottom: 20 },
  profileCard: { flex: 1 / 2, aspectRatio: 1, margin: 8, borderRadius: 12, overflow: "hidden", backgroundColor: "#fff", elevation: 4, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
  profileCardImage: { width: "100%", height: "100%", resizeMode: "cover" },
  profileCardOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: "flex-end", alignItems: "center", backgroundColor: "rgba(0, 0, 0, 0.3)", padding: 8 },
  profileCardText: { color: "#fff", fontWeight: "bold", textAlign: "center", fontSize: 14 },
  emptyText: { textAlign: 'center', marginTop: 50, fontSize: 16, color: '#888' }
});