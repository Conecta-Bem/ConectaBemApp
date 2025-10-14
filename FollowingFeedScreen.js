import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  Image,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  TouchableOpacity,
  Dimensions,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "./lib/supabase";
import { Video } from "expo-av";
import { formatDistanceToNowStrict } from "date-fns";
import { ptBR } from "date-fns/locale";

const { width } = Dimensions.get("window");

// ***************************************************
// NOTA: Reutilize o seu componente PostCard aqui
// ***************************************************
const PostCard = ({ post, onLike, onComment, currentUser }) => {
    // Implementação do seu PostCard (Copie o componente de HomeScreen)
    const likedByUser = post.likes?.some((l) => l.user_id === currentUser?.id);
  
    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Image
            source={{ uri: post.author?.avatar_url || "https://i.pravatar.cc/150" }}
            style={styles.avatar}
          />
          <View>
            <Text style={styles.authorName}>{post.author?.name || "Usuário"}</Text>
            <Text style={styles.timestamp}>
              {formatDistanceToNowStrict(new Date(post.created_at), {
                locale: ptBR,
                addSuffix: true,
              })}
            </Text>
          </View>
        </View>
        
        {post.conteudo ? <Text style={styles.postContent}>{post.conteudo}</Text> : null}
  
        {post.image_url && <Image source={{ uri: post.image_url }} style={styles.postMedia} />}
  
        {post.video_url && (
          <Video
            source={{ uri: post.video_url }}
            style={styles.postMedia}
            resizeMode="contain"
            useNativeControls
          />
        )}
  
        <View style={styles.cardActions}>
          <TouchableOpacity style={styles.actionButton} onPress={() => onLike(post)}>
            <Ionicons
              name={likedByUser ? "heart" : "heart-outline"}
              size={24}
              color={likedByUser ? "#e63946" : "#555"}
            />
            <Text style={styles.actionText}>{post.likes?.length || 0} Curtidas</Text>
          </TouchableOpacity>
  
          <TouchableOpacity style={styles.actionButton} onPress={() => onComment(post)}>
            <Ionicons name="chatbubble-outline" size={24} color="#555" />
            <Text style={styles.actionText}>{post.comments?.length || 0} Comentários</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
};
// ***************************************************

export default function FollowingFeedScreen({ navigation }) {
    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [currentUser, setCurrentUser] = useState(null);

    // Funções de Like, Comment e Notificação seriam as mesmas do HomeScreen

    const fetchUser = async () => {
        const { data } = await supabase.auth.getUser();
        setCurrentUser(data?.user);
    };

    // ===============================================
    // LÓGICA CHAVE: Busca posts APENAS de quem o usuário segue
    // ===============================================
    const fetchFollowingPosts = async () => {
        if (!currentUser) {
            setLoading(false);
            return;
        }

        try {
            setLoading(true);

            // 1. PRIMEIRO, BUSCA OS IDs dos usuários que o CURRENTE USER SEGUE
            const { data: followersData, error: followersError } = await supabase
                .from('followers')
                .select('followed_id')
                .eq('follower_id', currentUser.id);
            
            if (followersError) throw followersError;

            const followingIds = followersData.map(f => f.followed_id);

            // Se não segue ninguém, retorna vazio
            if (followingIds.length === 0) {
                setPosts([]);
                setLoading(false);
                return;
            }

            // 2. DEPOIS, BUSCA OS POSTS DESSES IDs
            const { data: postsData, error: postError } = await supabase
                .from("posts")
                .select("*, author:profiles(id, name, avatar_url)")
                .in("author", followingIds) // FILTRA PELOS IDs SEGUIDOS
                .order("created_at", { ascending: false });

            if (postError) throw postError;

            // Lógica de merge de likes e comments (Copie do seu HomeScreen)
            const postIds = postsData.map((p) => p.id);

            const { data: likesData } = await supabase
                .from("likes")
                .select("*")
                .in("post_id", postIds);

            const { data: commentsData } = await supabase
                .from("comments")
                .select("*, author:profiles(name, avatar_url)") 
                .in("post_id", postIds);

            const merged = postsData.map((p) => ({
                ...p,
                likes: likesData?.filter((l) => l.post_id === p.id) || [],
                comments: commentsData?.filter((c) => c.post_id === p.id) || [],
            }));
            // Fim da lógica de merge

            setPosts(merged);
        } catch (err) {
            console.error("Erro ao buscar posts de seguidores:", err);
            Alert.alert("Erro", "Não foi possível carregar o feed de seguidores.");
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        await fetchFollowingPosts();
    }, [currentUser]);

    useEffect(() => {
        fetchUser();
    }, []);

    useEffect(() => {
        if (currentUser) {
            fetchFollowingPosts();
        }
    }, [currentUser]);

    if (loading) {
        return (
            <View style={[styles.container, styles.center]}>
                <ActivityIndicator size="large" color="#5748a8" />
            </View>
        );
    }

    return (
        <View style={styles.container}>
            {/* Cabeçalho */}
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()}>
                    <Ionicons name="arrow-back" size={26} color="#333" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Seus Favoritos (Seguindo)</Text>
                <View style={{ width: 26 }} /> 
            </View>

            {/* Lista de posts */}
            <FlatList
                data={posts}
                renderItem={({ item }) => (
                    // Nota: Você precisará reintroduzir suas funções onLike/onComment/onShare reais aqui
                    <PostCard
                        post={item}
                        onLike={() => {}} // Substitua por sua função real
                        onComment={() => {}} // Substitua por sua função real
                        currentUser={currentUser}
                    />
                )}
                keyExtractor={(item) => item.id.toString()}
                contentContainerStyle={styles.listContainer}
                onRefresh={onRefresh}
                refreshing={refreshing}
                ListEmptyComponent={
                    <View style={styles.emptyContainer}>
                        <Ionicons name="star-outline" size={50} color="#888" />
                        <Text style={styles.emptyText}>Você não segue ninguém ou não há posts novos.</Text>
                    </View>
                }
            />
        </View>
    );
}

// 🎨 Estilos (Reutilizados do HomeScreen)
const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: "#f0f2f5" },
    center: { flex: 1, justifyContent: "center", alignItems: "center" },
    header: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingHorizontal: 20,
        paddingTop: 50,
        paddingBottom: 15,
        backgroundColor: "#FFF",
        borderBottomWidth: 1,
        borderBottomColor: "#e8e8e8",
    },
    headerTitle: { fontSize: 22, fontWeight: "bold", color: "#5748a8" },
    listContainer: { padding: 10 },
    card: { backgroundColor: "#FFF", borderRadius: 12, marginBottom: 15, overflow: "hidden", elevation: 2, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 3 },
    cardHeader: { flexDirection: "row", alignItems: "center", padding: 12 },
    avatar: { width: 45, height: 45, borderRadius: 22.5, marginRight: 12, borderWidth: 2, borderColor: "#82c0bc" },
    authorName: { fontSize: 16, fontWeight: "bold", color: "#333" },
    timestamp: { fontSize: 12, color: "#888" },
    postContent: { fontSize: 15, color: "#333", paddingHorizontal: 15, paddingBottom: 15, lineHeight: 22 },
    postMedia: { width: "100%", height: width * 0.8, backgroundColor: "#e0e0e0" },
    cardActions: { flexDirection: "row", justifyContent: "space-around", paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#f0f0f0" },
    actionButton: { flexDirection: "row", alignItems: "center", padding: 8 },
    actionText: { marginLeft: 6, fontSize: 14, color: "#555" },
    emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 50, height: 500 },
    emptyText: { textAlign: 'center', color: '#888', marginTop: 20, fontSize: 16 },
});