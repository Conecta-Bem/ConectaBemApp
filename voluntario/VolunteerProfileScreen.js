import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  StyleSheet,
  Dimensions,
  Modal,
  FlatList,
  Alert,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import { supabase } from "../lib/supabase"; // Certifique-se de que o caminho está correto
import { Buffer } from "buffer";
import { Video } from "expo-av";
import { useNavigation } from "@react-navigation/native"; // Importa hook de navegação

const screenWidth = Dimensions.get("window").width;

export default function VolunteerProfileScreen() {
  const navigation = useNavigation(); // Hook de navegação
  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("posts");

  const [conteudo, setConteudo] = useState("");
  const [media, setMedia] = useState(null);
  const [msg, setMsg] = useState("");
  const [editingPost, setEditingPost] = useState(null);

  const [modalVisible, setModalVisible] = useState(false);
  const [modalImage, setModalImage] = useState(null);

  const [isEditModalVisible, setEditModalVisible] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    bio: '',
  });

  useEffect(() => {
    loadData();
  }, []);
  
  useEffect(() => {
    if (msg.includes("sucesso") || msg.includes("excluído") || msg.includes("atualizado")) {
      const timer = setTimeout(() => setMsg(""), 3000); // Limpa a mensagem após 3 segundos
      loadData();
      return () => clearTimeout(timer); // Limpa o timer se o componente for desmontado
    }
  }, [msg]);

  async function loadData() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setLoading(false);
      return;
    };

    const { data: profileData, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();
    
    setProfile(profileData);
    
    if (profileError && profileError.code !== 'PGRST116') {
        console.error("Erro ao buscar perfil:", profileError);
        setLoading(false);
        return;
    }

    // --- PONTO CHAVE DA LÓGICA DE RESTRIÇÃO PARA VOLUNTÁRIOS ---
    if (!profileData || profileData.type !== 'Voluntario') {
      setLoading(false);
      return;
    }
    // -------------------------------------------------------------

    const { data: postsData } = await supabase
      .from("posts")
      .select("*, author:profiles(name, avatar_url)")
      .eq("author", user.id)
      .order("created_at", { ascending: false });
      
    setPosts(postsData || []);
    setLoading(false);
  }

  // --- FUNÇÃO PARA DESLOGAR ---
  async function handleSignOut() {
    Alert.alert(
      "Sair",
      "Tem certeza que deseja deslogar?",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Sair",
          onPress: async () => {
            const { error } = await supabase.auth.signOut();
            if (error) {
              Alert.alert("Erro ao sair", error.message);
            } else {
              // Navega para a tela de login ou outra tela inicial
              navigation.replace("Login"); // Ajuste 'Login' para o nome da sua tela de login
            }
          },
        },
      ],
      { cancelable: true }
    );
  }
  // ---------------------------

  const handleInputChange = (field, value) => {
    setFormData(prevData => ({ ...prevData, [field]: value }));
  };

  const openEditModal = () => {
    if (profile) {
      setFormData({
        name: profile.name || '',
        bio: profile.bio || '',
      });
      setEditModalVisible(true);
    }
  };

  async function handleUpdateProfile() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      Alert.alert("Erro", "Você precisa estar logado.");
      return;
    }

    const { error } = await supabase
      .from('profiles')
      .update(formData)
      .eq('id', user.id);

    if (error) {
      Alert.alert("Erro ao atualizar", error.message);
    } else {
      Alert.alert("Sucesso", "Perfil atualizado!");
      setEditModalVisible(false);
      loadData();
    }
  }

  async function pickMedia(type) {
    const isVideo = type === 'video';
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Atenção", "Precisamos de acesso à galeria para continuar!");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: isVideo ? ImagePicker.MediaTypeOptions.Videos : ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled) {
      setMedia({ uri: result.assets[0].uri, type: isVideo ? 'video' : 'image' });
    }
  }

  async function uploadMedia(mediaFile, userId) {
    if (!mediaFile) return null;
    try {
      const isVideo = mediaFile.type === 'video';
      const fileExt = isVideo ? 'mp4' : 'jpg';
      const contentType = isVideo ? 'video/mp4' : 'image/jpeg';
      const bucket = 'image'; // Nome do seu bucket no Supabase
      const filePath = `post_${userId}_${Date.now()}.${fileExt}`;
      const base64 = await FileSystem.readAsStringAsync(mediaFile.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const arrayBuffer = Uint8Array.from(Buffer.from(base64, "base64"));
      
      const { error } = await supabase.storage.from(bucket).upload(filePath, arrayBuffer, {
        contentType,
        upsert: false,
      });

      if (error) throw error;
      
      const { data } = supabase.storage.from(bucket).getPublicUrl(filePath);
      return data.publicUrl;
    } catch (err) {
      console.error("Erro no upload: ", err);
      Alert.alert("Erro de Upload", "Não foi possível carregar a mídia.");
      return null;
    }
  }

  async function handlePublish() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setMsg("Erro: usuário não autenticado.");
      return;
    }
    if (!conteudo && !media) {
      setMsg("Você precisa escrever algo ou selecionar uma mídia.");
      return;
    }

    let mediaUrl = null;
    if (media && !media.uri.startsWith('http')) {
      mediaUrl = await uploadMedia(media, user.id);
      if (!mediaUrl && media) {
        setMsg("Falha ao carregar mídia. Tente novamente.");
        return;
      }
    } else if (media) {
      mediaUrl = media.uri;
    }

    if (editingPost) {
      const updatedPost = {
        conteudo,
        image_url: media?.type === 'image' ? mediaUrl : editingPost.image_url,
        video_url: media?.type === 'video' ? mediaUrl : editingPost.video_url,
      };
      if (!media) {
        updatedPost.image_url = null;
        updatedPost.video_url = null;
      }

      const { error } = await supabase
        .from("posts")
        .update(updatedPost)
        .eq("id", editingPost.id);

      if (error) {
        setMsg(error.message);
      } else {
        setMsg("Post atualizado com sucesso!");
        setEditingPost(null);
        setConteudo("");
        setMedia(null);
      }
    } else {
      const newPost = {
        author: user.id,
        conteudo,
        image_url: media?.type === 'image' ? mediaUrl : null,
        video_url: media?.type === 'video' ? mediaUrl : null,
      };

      const { error } = await supabase.from("posts").insert(newPost);
      if (error) {
        setMsg(error.message);
      } else {
        setMsg("Publicação feita com sucesso!");
        setConteudo("");
        setMedia(null);
      }
    }
  }

  function startEditing(post) {
    setEditingPost(post);
    setConteudo(post.conteudo);
    if(post.image_url) setMedia({uri: post.image_url, type: 'image'});
    else if(post.video_url) setMedia({uri: post.video_url, type: 'video'});
    else setMedia(null);
  }

  async function deletePost(postId, imageUrl, videoUrl) {
    Alert.alert("Confirmação", "Deseja realmente excluir este post?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: async () => {
          const mediaUrl = imageUrl || videoUrl;
          if (mediaUrl) {
            try {
              const path = mediaUrl.split("/image/")[1];
              await supabase.storage.from("image").remove([path]);
            } catch (storageError) {
              console.error("Erro ao remover mídia do storage:", storageError);
            }
          }
          const { error } = await supabase.from("posts").delete().eq("id", postId);
          if (error) setMsg(error.message);
          else setMsg("Post excluído com sucesso!");
        },
      },
    ]);
  }

  const fotos = posts.filter(p => p.image_url);
  const videos = posts.filter(p => p.video_url);
  const avisos = posts.filter(p => !p.image_url && !p.video_url);

  const renderPostItem = ({ item }) => (
    <View style={styles.post}>
      <View style={styles.postHeader}>
        <Image source={{ uri: item.author?.avatar_url || "https://via.placeholder.com/150" }} style={styles.postAvatar} />
        <Text style={styles.postAuthor}>{item.author?.name}</Text>
      </View>
      {!!item.conteudo && <Text style={styles.postText}>{item.conteudo}</Text>}
      {!!item.image_url && <Image source={{ uri: item.image_url }} style={styles.postImage} />}
      {!!item.video_url && (
        <Video
          source={{ uri: item.video_url }}
          useNativeControls
          resizeMode="contain"
          style={styles.postVideo}
        />
      )}
      <View style={styles.postActionsContainer}>
        <TouchableOpacity onPress={() => startEditing(item)} style={styles.editBtn}>
          <Text style={styles.actionText}>Editar</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => deletePost(item.id, item.image_url, item.video_url)} style={styles.deleteBtn}>
          <Text style={styles.actionText}>Excluir</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderGridItem = ({ item }) => (
    <TouchableOpacity
      onPress={() => {
        setModalImage(item.image_url);
        setModalVisible(true);
      }}
      style={{ flex: 1 / 3, margin: 2 }}
    >
      <Image
        source={{ uri: item.image_url }}
        style={{ width: "100%", height: 120, borderRadius: 8 }}
      />
    </TouchableOpacity>
  );

  const data = tab === "posts" ? posts : tab === "fotos" ? fotos : tab === "videos" ? videos : avisos;
  const numColumns = tab === "fotos" ? 3 : 1;
  const renderItem = tab === "fotos" ? renderGridItem : renderPostItem;

  if (loading) {
    return <ActivityIndicator size="large" color="#2980b9" style={{flex: 1, justifyContent: 'center'}} />;
  }
  
  if (!profile || profile.type !== 'Voluntario') {
    return (
        <View style={styles.centeredContainer}>
            <Text style={styles.errorText}>Acesso Negado</Text>
            <Text style={styles.errorSubText}>Esta página é exclusiva para perfis de Voluntários.</Text>
        </View>
    );
  }

  return (
  <>
    <FlatList
      style={styles.container}
      data={data}
      keyExtractor={item => item.id.toString()}
      numColumns={numColumns}
      renderItem={renderItem}
      key={numColumns === 1 ? 'LIST' : 'GRID'}
      ListHeaderComponent={
        <>
          <View style={styles.headerContainer}>
            {profile?.background_url ? (
              <Image source={{ uri: profile.background_url }} style={styles.background} />
            ) : (
              <View style={[styles.background, { backgroundColor: '#3498db' }]} />
            )}
            <View style={styles.headerContent}>
              <View style={styles.avatarContainer}>
                <Image
                  source={{ uri: profile?.avatar_url || "https://via.placeholder.com/150" }}
                  style={styles.avatar}
                />
              </View>
              <Text style={styles.name}>{profile?.name}</Text>
              <Text style={styles.desc}>{profile?.bio || "Adicione uma bio para seu perfil!"}</Text>
              
              <View style={styles.profileActions}>
                <TouchableOpacity style={styles.editProfileButton} onPress={openEditModal}>
                  <Text style={styles.profileButtonText}>Editar Perfil</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
                  <Text style={styles.profileButtonText}>Sair</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          <View style={styles.tabs}>
            {["posts", "fotos", "videos", "avisos"].map(t => (
              <TouchableOpacity
                key={t}
                style={[styles.tab, tab === t && styles.activeTab]}
                onPress={() => setTab(t)}
              >
                <Text style={[styles.tabText, tab === t && styles.activeTabText]}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {tab === "posts" && (
            <View style={styles.newPost}>
              <Text style={styles.newPostTitle}>
                {editingPost ? "Editando Publicação" : "Nova Publicação"}
              </Text>
              <TextInput
                style={styles.input}
                placeholder="O que você deseja compartilhar?"
                placeholderTextColor="#aaa"
                value={conteudo}
                onChangeText={setConteudo}
                multiline
              />
              
              {media && (
                <View style={styles.previewContainer}>
                  {media.type === 'image' ? (
                    <Image source={{ uri: media.uri }} style={styles.preview} />
                  ) : (
                    <Video source={{ uri: media.uri }} style={styles.preview} useNativeControls resizeMode="contain" />
                  )}
                  <TouchableOpacity onPress={() => setMedia(null)} style={styles.removeMediaButton}>
                    <Text style={styles.removeMediaButtonText}>X</Text>
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.mediaButtonsContainer}>
                <TouchableOpacity style={styles.imagePickerButton} onPress={() => pickMedia('image')}>
                    <Text style={styles.pubButtonText}>Selecionar Imagem</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.imagePickerButton} onPress={() => pickMedia('video')}>
                    <Text style={styles.pubButtonText}>Selecionar Vídeo</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity style={styles.pubButton} onPress={handlePublish}>
                <Text style={styles.pubButtonText}>{editingPost ? "Salvar Alterações" : "Publicar"}</Text>
              </TouchableOpacity>
              
              {editingPost && (
                <TouchableOpacity style={styles.cancelEditButton} onPress={() => { setEditingPost(null); setConteudo(''); setMedia(null); }}>
                    <Text style={styles.cancelEditText}>Cancelar Edição</Text>
                </TouchableOpacity>
              )}

              {msg ? <Text style={styles.msg}>{msg}</Text> : null}
            </View>
          )}
        </>
      }
    />

    <Modal visible={modalVisible} transparent={true} animationType="fade">
      <View style={styles.modalContainer}>
        <TouchableOpacity style={styles.modalCloseButton} onPress={() => setModalVisible(false)}>
          <Text style={styles.modalCloseButtonText}>X</Text>
        </TouchableOpacity>
        <Image source={{ uri: modalImage }} style={styles.modalImage} resizeMode="contain" />
      </View>
    </Modal>

    <Modal visible={isEditModalVisible} animationType="slide" onRequestClose={() => setEditModalVisible(false)}>
        <ScrollView style={styles.editModalContainer}>
            <View style={styles.editModalContent}>
                <Text style={styles.editModalTitle}>Editar Perfil do Voluntário</Text>
                
                <Text style={styles.inputLabel}>Nome</Text>
                <TextInput style={styles.modalInput} value={formData.name} onChangeText={(text) => handleInputChange('name', text)} />
                
                <Text style={styles.inputLabel}>Bio / Descrição</Text>
                <TextInput style={[styles.modalInput, {height: 100}]} value={formData.bio} onChangeText={(text) => handleInputChange('bio', text)} multiline />
                
                <TouchableOpacity style={styles.saveButton} onPress={handleUpdateProfile}>
                    <Text style={styles.saveButtonText}>Salvar Alterações</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.cancelButton} onPress={() => setEditModalVisible(false)}>
                    <Text style={styles.cancelButtonText}>Cancelar</Text>
                </TouchableOpacity>
            </View>
        </ScrollView>
    </Modal>
  </>
  );
}

const styles = StyleSheet.create({
  centeredContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#f5f5f5',
  },
  errorText: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#d32f2f',
    marginBottom: 8,
  },
  errorSubText: {
    fontSize: 16,
    color: '#555',
    textAlign: 'center',
  },
  container: {
    flex: 1,
    backgroundColor: "#f0f2f5",
  },
  headerContainer: {
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#ddd",
  },
  background: {
    width: "100%",
    height: 180,
  },
  headerContent: {
    alignItems: "center",
    padding: 15,
    marginTop: -105,
  },
  avatarContainer: {
    borderWidth: 4,
    borderColor: "white",
    borderRadius: 179,
    backgroundColor: 'white',
  },
  avatar: {
    width: 180,
    height: 180,
    borderRadius: 175,
  },
  name: {
    fontSize: 22,
    fontWeight: "bold",
    marginTop: 10,
    color: '#000000ff', // roxo
  },
  desc: {
    fontSize: 14,
    color: "#666",
    marginTop: 5,
    textAlign: "center",
    paddingHorizontal: 20,
  },
  profileActions: {
    flexDirection: "row",
    marginTop: 20,
  },
  editProfileButton: {
    backgroundColor: "#5748a8", // roxo escuro
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 18,
    marginHorizontal: 5,
  },
  signOutButton: {
    backgroundColor: "#bd7389ff", // verde água
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 18,
    marginHorizontal: 5,
  },
  profileButtonText: {
    color: "white",
    fontWeight: "bold",
  },
  tabs: {
    flexDirection: "row",
    justifyContent: "space-around",
    backgroundColor: "white",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#ddd',
  },
  tab: {
    paddingVertical: 6,
    paddingHorizontal: 18,
    borderRadius: 16,
    backgroundColor: "#eee",
  },
  activeTab: {
    backgroundColor: "#5748a8", // lilás para a aba ativa
  },
  tabText: {
    fontSize: 15,
    color: "#666",
    fontWeight: "600",
  },
  activeTabText: {
    color: "white",
    fontWeight: "bold",
  },
  newPost: {
    padding: 15,
    backgroundColor: "white",
    margin: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#ffffffff",
  },
  newPostTitle: {
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 10,
    color: '#5748a8',
  },
  input: {
    backgroundColor: "#f0f2f5",
    borderRadius: 8,
    padding: 10,
    minHeight: 80,
    textAlignVertical: "top",
    color: '#34495e',
  },
  mediaButtonsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  imagePickerButton: {
    backgroundColor: "#5748a8", // roxo
    padding: 10,
    borderRadius: 12,
    alignItems: "center",
    flex: 1,
    marginHorizontal: 5,
  },
  pubButton: {
    backgroundColor: "#82c0bc", // verde água
    padding: 12,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 10,
  },
  pubButtonText: {
    color: "white",
    fontWeight: "bold",
  },
  cancelEditButton: {
    backgroundColor: "#ca80c2", // lilás
    padding: 10,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 8,
  },
  cancelEditText: {
    color: "white",
    fontWeight: "bold",
  },
  msg: {
    marginTop: 10,
    color: "green",
    textAlign: "center",
  },
  previewContainer: {
    position: 'relative',
    marginTop: 10,
  },
  preview: {
    width: "100%",
    height: 200,
    borderRadius: 8,
  },
  removeMediaButton: {
    position: 'absolute',
    top: 5,
    right: 5,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 15,
    width: 30,
    height: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeMediaButtonText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 16,
  },
  post: {
    backgroundColor: "white",
    marginVertical: 5,
    marginHorizontal: 10,
    borderRadius: 12,
    padding: 15,
    borderWidth: 1,
    borderColor: "#ffffffff", // borda verde água
  },
  postHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  postAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginRight: 10,
  },
  postAuthor: {
    fontWeight: "bold",
    color: '#000000ff',
  },
  postText: {
    marginBottom: 10,
    lineHeight: 20,
    color: '#34495e',
  },
  postImage: {
    width: "100%",
    height: 200,
    borderRadius: 8,
    marginTop: 5,
  },
  postVideo: {
    width: "100%",
    height: 200,
    borderRadius: 8,
    marginTop: 5,
  },
  postActionsContainer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#eee',
    paddingTop: 10,
  },
  editBtn: {
    backgroundColor: '#5748a8', // roxo
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 6,
    marginHorizontal: 5,
  },
  deleteBtn: {
    backgroundColor: '#ca80c2', // lilás para deletar
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 6,
    marginHorizontal: 5,
  },
  actionText: {
    color: 'white',
    fontWeight: 'bold',
  },
  modalContainer: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.9)",
    justifyContent: "center",
    alignItems: "center",
  },
  modalCloseButton: {
    position: "absolute",
    top: 40,
    right: 20,
    zIndex: 1,
  },
  modalCloseButtonText: {
    color: "white",
    fontSize: 30,
  },
  modalImage: {
    width: '95%',
    height: '80%',
  },
  editModalContainer: {
    flex: 1,
    paddingTop: 40,
  },
  editModalContent: {
    padding: 20,
  },
  editModalTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 20,
    textAlign: 'center',
    color: '#5748a8',
  },
  inputLabel: {
    fontSize: 16,
    color: '#333',
    marginBottom: 5,
    marginTop: 10,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    padding: 10,
    fontSize: 16,
    marginBottom: 10,
    color: '#34495e',
  },
  saveButton: {
    backgroundColor: '#82c0bc', // verde água
    padding: 15,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 20,
  },
  saveButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
  cancelButton: {
    backgroundColor: '#ca80c2', // lilás
    padding: 15,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  cancelButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  }
});
