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
  Modal,
  TextInput,
  Share,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "./lib/supabase";
import { Video } from "expo-av";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale"; 
import { useNavigation } from "@react-navigation/native"; // 👈 NOVO: Importa o hook

const { width } = Dimensions.get("window");

// Componente para cada post
// RECEBE NAVIGATION NAS PROPS
const PostCard = ({ post, onLike, onComment, onShare, currentUser, navigation }) => {
  const likedByUser = post.likes?.some((l) => l.user_id === currentUser?.id);

  const goToProfile = () => {
    if (post.author?.id) { 
        navigation.navigate("ProfileDetailScreen", { profileId: post.author.id });
    }
  };

  return (
    <View style={styles.card}>
        {/* Cabeçalho */}
      <View style={styles.cardHeader}>
        <Image
          source={{ uri: post.author?.avatar_url || "https://i.pravatar.cc/150" }}
          style={styles.avatar}
        />
        <TouchableOpacity onPress={goToProfile} style={styles.authorContainer}> {/* 👈 CLICÁVEL AQUI */}
          <Text style={styles.authorName}>{post.author?.name || "Usuário"}</Text>
          <Text style={styles.timestamp}>
            {formatDistanceToNow(new Date(post.created_at), {
              locale: ptBR,
              addSuffix: true,
              includeSeconds: true,
            })}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Conteúdo */}
      {post.conteudo ? <Text style={styles.postContent}>{post.conteudo}</Text> : null}

      {/* Imagem */}
      {post.image_url && <Image source={{ uri: post.image_url }} style={styles.postMedia} />}

      {/* Vídeo */}
      {post.video_url && (
        <Video
          source={{ uri: post.video_url }}
          style={styles.postMedia}
          resizeMode="contain"
          useNativeControls
        />
      )}

      {/* Ações */}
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

        <TouchableOpacity style={styles.actionButton} onPress={() => onShare(post)}>
          <Ionicons name="arrow-redo-outline" size={24} color="#555" />
          <Text style={styles.actionText}>Compartilhar</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

// Tela principal
export default function HomeScreen({ navigation }) { // Recebe navigation aqui
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedPost, setSelectedPost] = useState(null);
  const [commentText, setCommentText] = useState("");
  const [comments, setComments] = useState([]);

  // ... (funções createNotification, fetchPosts, fetchUser, onRefresh, fetchComments, handleLike, sendComment são iguais) ...

  const createNotification = async (recipientId, senderId, type, postId = null) => {
    if (!recipientId || recipientId === senderId) return; 

    try {
        await supabase.from("notifications").insert({
            user_id: recipientId,
            sender_id: senderId,
            type: type,
            related_post_id: postId,
        });
    } catch (err) {
        console.error("Erro ao criar notificação:", err);
    }
  };

  const fetchPosts = async () => {
    try {
      if (!refreshing) setLoading(true); 

      const { data: postsData, error: postError } = await supabase
        .from("posts")
        .select("*, author:profiles(id, name, avatar_url)")
        .order("created_at", { ascending: false });

      if (postError) throw postError;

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

      setPosts(merged);
    } catch (err) {
      console.error("Erro ao buscar posts:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const fetchUser = async () => {
    const { data } = await supabase.auth.getUser();
    setCurrentUser(data?.user);
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchPosts();
  }, []);

  const fetchComments = async (postId) => {
    const { data, error } = await supabase
      .from("comments")
      .select(`
        id,
        created_at,
        content,
        author:profiles(name, avatar_url)
      `)
      .eq("post_id", postId)
      .order("created_at", { ascending: true });

    if (error) {
        console.error("Erro ao carregar comentários:", error);
    } else {
        setComments(data);
    }
  };
  
  const handleLike = async (post) => {
    if (!currentUser) return Alert.alert("Erro", "Faça login para curtir posts!");
    
    const recipientId = post.author?.id; 

    const liked = post.likes?.some((l) => l.user_id === currentUser.id);

    if (liked) {
      await supabase
        .from("likes")
        .delete()
        .eq("post_id", post.id)
        .eq("user_id", currentUser.id);
    } else {
      await supabase
        .from("likes")
        .insert({ post_id: post.id, user_id: currentUser.id });
        
      await createNotification(recipientId, currentUser.id, 'like', post.id); 
    }
    fetchPosts();
  };

  const sendComment = async () => {
    if (!commentText.trim()) return;
    if (!currentUser) {
        Alert.alert("Erro", "Faça login para comentar.");
        return;
    }
    if (!selectedPost?.id) {
        Alert.alert("Erro", "Post não selecionado.");
        return;
    }

    const recipientId = selectedPost.author?.id;

    try {
        await supabase.from("comments").insert({
          post_id: selectedPost.id,
          user_id: currentUser.id,
          content: commentText.trim(), 
        });
    
        await createNotification(recipientId, currentUser.id, 'comment', selectedPost.id);
    
        setCommentText(""); 
        await fetchComments(selectedPost.id); 
        fetchPosts();

    } catch (error) {
        console.error("Erro ao enviar comentário:", error);
        Alert.alert("Erro", "Não foi possível enviar o comentário.");
    }
  };
  
  // Funções de Inicialização e Ações
  useEffect(() => {
    fetchUser();
    fetchPosts();
  }, []);

  const handleComment = async (post) => {
    if (!currentUser) return Alert.alert("Erro", "Faça login para comentar posts!");
    setSelectedPost(post);
    setModalVisible(true);
    fetchComments(post.id); 
  };

  const handleShare = async (post) => {
    try {
      await Share.share({
        message: `${post.conteudo || "Confira este post!"}\n\nhttps://seuapp.com/posts/${post.id}`,
      });
    } catch (error) {
      Alert.alert("Erro ao compartilhar", error.message);
    }
  };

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
        {/* ESPAÇO VAZIO (mantém o título centralizado) */}
        <View style={{ width: 26 }} /> 
        
        <Text style={styles.headerTitle}>Feed de Novidades</Text>
        
        <TouchableOpacity onPress={() => navigation.navigate("Notifications")}>
          <Ionicons name="notifications-outline" size={26} color="#333" />
        </TouchableOpacity>
      </View>

      {/* Lista de posts */}
      <FlatList
        data={posts}
        renderItem={({ item }) => (
          <PostCard
            post={item}
            onLike={handleLike}
            onComment={handleComment}
            onShare={handleShare}
            currentUser={currentUser}
            navigation={navigation} // 👈 PASSANDO NAVIGATION PARA O POSTCARD
          />
        )}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={styles.listContainer}
        onRefresh={onRefresh}
        refreshing={refreshing}
        ListEmptyComponent={
            <Text style={styles.noComments}>Nenhum post encontrado. Puxe para atualizar!</Text>
        }
      />

      {/* Modal de comentários */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <KeyboardAvoidingView
          style={styles.modalContainer}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={styles.modalContent}>
            {/* Header */}
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Comentários</Text>
              <TouchableOpacity onPress={() => { setModalVisible(false); setSelectedPost(null); }}>
                <Ionicons name="close" size={26} color="#444" />
              </TouchableOpacity>
            </View>

            {/* Lista de comentários */}
            <FlatList
              data={comments}
              keyExtractor={(item) => item.id.toString()}
              renderItem={({ item }) => (
                <View style={styles.commentItem}>
                  <Image
                    source={{ uri: item.author?.avatar_url || "https://i.pravatar.cc/100" }}
                    style={styles.commentAvatar}
                  />
                  <View style={styles.commentBubble}>
                    <Text style={styles.commentAuthor}>{item.author?.name || "Usuário"}</Text>
                    <Text style={styles.commentText}>{item.content}</Text> 
                  </View>
                </View>
              )}
              ListEmptyComponent={
                <Text style={styles.noComments}>Nenhum comentário ainda 😶</Text>
              }
            />

            {/* Input de comentário */}
            <View style={styles.commentInputContainer}>
              <TextInput
                style={styles.commentInput}
                placeholder="Digite seu comentário..."
                value={commentText}
                onChangeText={setCommentText}
                editable={!!currentUser} 
              />
              <TouchableOpacity onPress={sendComment} disabled={!currentUser || !commentText.trim()}>
                <Ionicons 
                    name="send" 
                    size={24} 
                    color={!currentUser || !commentText.trim() ? "#ccc" : "#5748a8"} 
                />
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

// 🎨 Estilos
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
  headerTitle: { 
    fontSize: 22, 
    fontWeight: "bold", 
    color: "#5748a8",
    // Removido style={{ flex: 1, textAlign: 'center' }} para simplificar a correção
  },
  listContainer: { padding: 10 },
  card: { backgroundColor: "#FFF", borderRadius: 12, marginBottom: 15, overflow: "hidden", elevation: 2, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 3 },
  cardHeader: { flexDirection: "row", alignItems: "center", padding: 12 },
  avatar: { width: 45, height: 45, borderRadius: 22.5, marginRight: 12, borderWidth: 2, borderColor: "#82c0bc" },
  // NOVO ESTILO para tornar a área do autor clicável
  authorContainer: { 
      justifyContent: 'center', 
      flex: 1 
  },
  authorName: { fontSize: 16, fontWeight: "bold", color: "#333" },
  timestamp: { fontSize: 12, color: "#888" },
  postContent: { fontSize: 15, color: "#333", paddingHorizontal: 15, paddingBottom: 15, lineHeight: 22 },
  postMedia: { width: "100%", height: width * 0.8, backgroundColor: "#e0e0e0" },
  cardActions: { flexDirection: "row", justifyContent: "space-around", paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#f0f0f0" },
  actionButton: { flexDirection: "row", alignItems: "center", padding: 8 },
  actionText: { marginLeft: 6, fontSize: 14, color: "#555" },
  modalContainer: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
  modalContent: { backgroundColor: "#FFF", borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "85%", paddingBottom: 10 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 15, borderBottomWidth: 1, borderColor: "#eee" },
  modalTitle: { fontSize: 18, fontWeight: "bold" },
  commentItem: { flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 15, paddingVertical: 8 },
  commentAvatar: { width: 35, height: 35, borderRadius: 17.5, marginRight: 10 },
  commentBubble: { backgroundColor: "#f0f2f5", borderRadius: 10, padding: 8, flex: 1 },
  commentAuthor: { fontWeight: "bold", marginBottom: 2 },
  commentText: { color: "#333" },
  noComments: { textAlign: "center", color: "#888", marginVertical: 15 },
  commentInputContainer: { flexDirection: "row", alignItems: "center", padding: 10, borderTopWidth: 1, borderColor: "#eee", backgroundColor: "#fff" },
  commentInput: { flex: 1, backgroundColor: "#f0f2f5", borderRadius: 20, paddingHorizontal: 15, paddingVertical: 8, marginRight: 10 },
});