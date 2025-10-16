import React, { useEffect, useState, useCallback } from "react";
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
    KeyboardAvoidingView, // Importado para o Modal de Comentários
    Platform,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import { supabase } from "../lib/supabase";
import { Buffer } from "buffer";
import { Video } from "expo-av";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

const screenWidth = Dimensions.get("window").width;

export default function VolunteerProfileScreen() {
    const navigation = useNavigation();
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
    
    // ESTADOS DE INTERAÇÃO
    const [comments, setComments] = useState([]);
    const [commentText, setCommentText] = useState("");
    const [selectedPost, setSelectedPost] = useState(null); // Post selecionado para o modal

    // Variável auxiliar para obter o ID do usuário logado
    const currentUserId = profile?.id;

    // Função genérica de upload para posts, avatar e background
    const uploadMedia = useCallback(async (mediaFile, userId, type = 'post') => {
        if (!mediaFile) return null;
        try {
            const isVideo = mediaFile.type === 'video';
            const fileExt = isVideo ? 'mp4' : 'jpg';
            const contentType = isVideo ? 'video/mp4' : 'image/jpeg';
            const bucket = 'image';
            const prefix = type === 'avatar' ? 'avatar' : type === 'background' ? 'background' : 'post';
            const filePath = `${prefix}_${userId}_${Date.now()}.${fileExt}`;
            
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
            console.error("Erro no upload:", err);
            Alert.alert("Erro de Upload", `Não foi possível carregar a mídia. ${err.message}`);
            return null;
        }
    }, []);

    // Função para buscar likes e comentários e fundir com os posts
    const fetchPostInteractions = async (postsData, profileData) => {
        const postIds = postsData?.map((p) => p.id) || [];

        const { data: likesData } = await supabase
            .from("likes")
            .select("post_id, user_id")
            .in("post_id", postIds);
            
        const { data: commentsData } = await supabase
            .from("comments")
            .select("post_id, id") 
            .in("post_id", postIds);
        
        return postsData.map((post) => ({
            ...post,
            author: profileData,
            likes: likesData?.filter(l => l.post_id === post.id) || [],
            comments: commentsData?.filter(c => c.post_id === post.id) || [],
        }));
    };

    const loadData = useCallback(async () => {
        setLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            setLoading(false);
            return;
        }

        const { data: profileData, error: profileError } = await supabase
            .from("profiles")
            .select("*")
            .eq("id", user.id)
            .single();
        
        if (profileError && profileError.code !== 'PGRST116') {
            console.error("Erro ao buscar perfil:", profileError);
            setLoading(false);
            return;
        }

        setProfile(profileData);
        
        // Acesso restrito
        if (!profileData || profileData.type !== 'Voluntario') {
            setLoading(false);
            return;
        }

        const { data: postsData } = await supabase
            .from("posts")
            .select("id, conteudo, image_url, video_url, created_at, author")
            .eq("author", user.id)
            .order("created_at", { ascending: false });
            
        const mergedPosts = await fetchPostInteractions(postsData || [], profileData);

        setPosts(mergedPosts);
        setLoading(false);
    }, [navigation]);

    useEffect(() => {
        loadData();
    }, [loadData]);
    
    useEffect(() => {
        if (msg.includes("sucesso") || msg.includes("excluído") || msg.includes("atualizado")) {
            const timer = setTimeout(() => setMsg(""), 3000);
            loadData();
            return () => clearTimeout(timer);
        }
    }, [msg, loadData]);

    // ===============================================
    // FUNÇÕES DE INTERAÇÃO (LIKE/COMMENT)
    // ===============================================

    const handleLike = async (post) => {
        if (!currentUserId) return Alert.alert("Erro", "Você precisa estar logado para curtir posts!");
        
        const liked = post.likes?.some((l) => l.user_id === currentUserId);
        const postId = post.id;
        const userId = currentUserId;

        try {
            if (liked) {
                await supabase.from("likes").delete().eq("post_id", postId).eq("user_id", userId);
            } else {
                await supabase.from("likes").insert({ post_id: postId, user_id: userId });
            }
            loadData(); // Atualiza o feed
        } catch (error) {
            console.error("Erro ao curtir:", error);
            Alert.alert("Erro", "Não foi possível registrar a curtida.");
        }
    };
    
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

    const handleComment = (post) => {
        if (!currentUserId) return Alert.alert("Erro", "Faça login para comentar posts!");
        
        // 🚀 CORREÇÃO PRINCIPAL: Garante que os estados sejam limpos antes de abrir
        setModalImage(null); 
        setSelectedPost(post);
        setCommentText(""); // Limpa o texto anterior
        
        setModalVisible(true); 
        fetchComments(post.id); 
    };

    const sendComment = async () => {
        if (!commentText.trim()) return;
        if (!currentUserId) return Alert.alert("Erro", "Faça login para comentar.");
        if (!selectedPost?.id) return Alert.alert("Erro", "Post não selecionado.");

        try {
            await supabase.from("comments").insert({
                post_id: selectedPost.id,
                user_id: currentUserId,
                content: commentText.trim(), 
            });
        
            setCommentText(""); 
            await fetchComments(selectedPost.id); 
            loadData(); // Atualiza a contagem no feed

        } catch (error) {
            console.error("Erro ao enviar comentário:", error);
            Alert.alert("Erro", "Não foi possível enviar o comentário.");
        }
    };


    // ===============================================
    // FUNÇÕES DE PERFIL E POSTAGEM
    // ===============================================

    async function handleSignOut() {
        Alert.alert(
            "Sair",
            "Tem certeza que deseja deslogar?",
            [
                { text: "Cancelar", style: "cancel" },
                {
                    text: "Sair",
                    style: "destructive",
                    onPress: async () => {
                        const { error } = await supabase.auth.signOut();
                        if (error) Alert.alert("Erro ao sair", error.message);
                        else navigation.replace("LoginScreen");
                    },
                },
            ],
            { cancelable: true }
        );
    }
    
    async function handleDeleteAccount() {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
    
        Alert.alert(
            "ATENÇÃO: Excluir Conta",
            "Tem certeza absoluta que deseja excluir sua conta Voluntário? TODOS os seus dados serão PERDIDOS PERMANENTEMENTE.",
            [
                { text: "Cancelar", style: "cancel" },
                {
                    text: "Excluir Permanentemente",
                    style: "destructive",
                    onPress: async () => {
                        setLoading(true);
                        try {
                            // Tenta chamar a função RPC para exclusão total (melhor prática)
                            const { error: rpcError } = await supabase.rpc('delete_self_user');

                            if (rpcError && rpcError.code !== '42883') { 
                                console.error("Erro ao chamar RPC ou RPC falhou:", rpcError);
                            }

                            // --- Exclusão manual (Fallback/Necessário se não houver CASCADE) ---
                            await supabase.from("likes").delete().eq("user_id", user.id);
                            await supabase.from("comments").delete().eq("user_id", user.id);
                            await supabase.from("followers").delete().or(`follower_id.eq.${user.id},followed_id.eq.${user.id}`);
                            
                            const { data: postsToDelete } = await supabase.from("posts").select("id, image_url, video_url").eq("author", user.id);
                            if (postsToDelete) {
                                for (const post of postsToDelete) {
                                    const mediaUrl = post.image_url || post.video_url;
                                    if (mediaUrl) {
                                        try {
                                            const bucketName = 'image';
                                            const parts = mediaUrl.split(`/${bucketName}/`);
                                            if (parts.length > 1) {
                                                const filePath = parts.slice(1).join(`/${bucketName}/`); 
                                                await supabase.storage.from(bucketName).remove([filePath]);
                                            }
                                        } catch (e) { console.error("Falha ao remover mídia:", e); }
                                    }
                                }
                            }
                            await supabase.from("posts").delete().eq("author", user.id);
                            await supabase.from("profiles").delete().eq("id", user.id);
                            // --------------------------------------------------------------------
    
                            await supabase.auth.signOut();
                            Alert.alert("Conta Excluída", "Sua conta foi excluída com sucesso.");
                            navigation.replace("LoginScreen");

                        } catch (error) {
                            console.error("Erro durante a exclusão:", error);
                            Alert.alert("Erro", "Não foi possível excluir a conta. Verifique RLS e configurações de exclusão.");
                        } finally {
                            setLoading(false);
                        }
                    },
                },
            ]
        );
    }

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

        // Os campos de ONG (address, phone, ong_category) não devem ser atualizados em VolunteerProfileScreen,
        // mas se a tabela for a mesma, o RLS deve impedir updates em colunas de terceiros.
        const updateData = { name: formData.name, bio: formData.bio };

        const { error } = await supabase
            .from('profiles')
            .update(updateData)
            .eq('id', user.id);

        if (error) {
            Alert.alert("Erro ao atualizar", error.message);
        } else {
            Alert.alert("Sucesso", "Perfil atualizado!");
            setEditModalVisible(false);
            loadData();
        }
    }

    async function pickAvatar() {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
            Alert.alert("Atenção", "Permissão negada.");
            return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            allowsEditing: true,
            aspect: [1, 1], // Força aspecto quadrado
            quality: 0.8,
        });

        if (!result.canceled) {
            const mediaFile = { uri: result.assets[0].uri, type: 'image' };
            const newAvatarUrl = await uploadMedia(mediaFile, user.id, 'avatar');
            if (newAvatarUrl) {
                const { error } = await supabase.from('profiles').update({ avatar_url: newAvatarUrl }).eq('id', user.id);
                if (error) Alert.alert("Erro ao atualizar avatar", error.message);
                else loadData();
            }
        }
    }

    async function pickBackground() {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
            Alert.alert("Atenção", "Permissão negada.");
            return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            allowsEditing: true,
            aspect: [16, 9], // Aspecto widescreen para capa
            quality: 0.8,
        });

        if (!result.canceled) {
            const mediaFile = { uri: result.assets[0].uri, type: 'image' };
            const newBackgroundUrl = await uploadMedia(mediaFile, user.id, 'background');
            if (newBackgroundUrl) {
                const { error } = await supabase.from('profiles').update({ background_url: newBackgroundUrl }).eq('id', user.id);
                if (error) Alert.alert("Erro ao atualizar capa", error.message);
                else loadData();
            }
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
            mediaUrl = await uploadMedia(media, user.id, 'post');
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

    // FUNÇÃO deletePost CORRIGIDA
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
                            const bucketName = 'image';
                            const parts = mediaUrl.split(`/${bucketName}/`);
                            
                            if (parts.length > 1) {
                                const filePath = parts.slice(1).join(`/${bucketName}/`); 
                                
                                const { error: storageError } = await supabase.storage
                                    .from(bucketName)
                                    .remove([filePath]);

                                if (storageError) {
                                    console.error("Erro ao remover mídia do storage:", storageError);
                                    Alert.alert("Aviso", "A mídia do post pode não ter sido excluída corretamente.");
                                }
                            }
                        } catch (storageError) {
                            console.error("Erro geral no processamento de exclusão de mídia:", storageError);
                        }
                    }
                    
                    const { error: postError } = await supabase.from("posts").delete().eq("id", postId);
                    if (postError) {
                        setMsg(`Erro ao excluir post: ${postError.message}`);
                        console.error("Erro ao excluir registro do post:", postError);
                    }
                    else {
                        setMsg("Post excluído com sucesso!");
                    }
                },
            },
        ]);
    }

    const fotos = posts.filter(p => p.image_url);
    const videos = posts.filter(p => p.video_url);
    const avisos = posts.filter(p => !p.image_url && !p.video_url);

    // ===============================================
    // RENDERIZAÇÃO DO ITEM DE POST COM INTERAÇÃO
    // ===============================================
    const renderPostItem = ({ item }) => {
        const isLiked = currentUserId ? item.likes?.some(like => like.user_id === currentUserId) : false;
        
        return (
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
                
                {/* Contadores de Likes e Comments */}
                <View style={styles.postStats}>
                    <TouchableOpacity style={styles.statItem} onPress={() => handleLike(item)}>
                        <Ionicons 
                            name={isLiked ? "heart" : "heart-outline"} 
                            size={18} 
                            color={isLiked ? "#e63946" : "#555"} 
                            style={{ marginRight: 5 }} 
                        />
                        <Text style={styles.statText}>{item.likes?.length || 0} Curtidas</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.statItem} onPress={() => handleComment(item)}>
                        <Ionicons name="chatbubble-outline" size={18} color="#3498db" style={{ marginRight: 5 }} />
                        <Text style={styles.statText}>{item.comments?.length || 0} Comentários</Text>
                    </TouchableOpacity>
                </View>

                {/* Ações para o próprio usuário */}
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
    };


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
    
    // NOTE: A lógica abaixo está incorreta no código que você forneceu, pois restringe a ONG,
    // mas o nome do componente é VolunteerProfileScreen. Assumindo que você quer restringir
    // APENAS o Voluntário a ver esta tela, mas o perfil é do Voluntário.
    if (!profile || profile.type !== 'Voluntario') {
        return (
            <View style={styles.centeredContainer}>
                <Text style={styles.errorText}>Acesso Negado</Text>
                <Text style={styles.errorSubText}>Esta página é exclusiva para perfis de Voluntários.</Text>
                <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
                    <Text style={styles.profileButtonText}>Sair</Text>
                </TouchableOpacity>
            </View>
        );
    }

    return (
    <View style={styles.container}>
        <FlatList
            style={styles.listContainer}
            data={data}
            keyExtractor={item => item.id.toString()}
            numColumns={numColumns}
            renderItem={renderItem}
            key={numColumns === 1 ? 'LIST' : 'GRID'}
            contentContainerStyle={styles.listContentContainer}
            ListHeaderComponent={
                <>
                    <View style={styles.headerContainer}>
                        {/* ÁREA DA CAPA */}
                        <TouchableOpacity style={styles.backgroundWrapper} onPress={pickBackground}>
                            {profile?.background_url ? (
                                <Image source={{ uri: profile.background_url }} style={styles.background} />
                            ) : (
                                <View style={[styles.background, { backgroundColor: '#3498db' }]} />
                            )}
                             <View style={styles.changeMediaIcon}>
                                <Ionicons name="camera" size={24} color="white" />
                            </View>
                        </TouchableOpacity>
                        
                        <View style={styles.headerContent}>
                            {/* ÁREA DO AVATAR */}
                            <TouchableOpacity style={styles.avatarContainer} onPress={pickAvatar}>
                                <Image
                                    source={{ uri: profile?.avatar_url || "https://via.placeholder.com/150" }}
                                    style={styles.avatar}
                                />
                                <View style={styles.changeAvatarIcon}>
                                    <Ionicons name="camera" size={24} color="white" />
                                </View>
                            </TouchableOpacity>

                            <Text style={styles.name}>{profile?.name}</Text>
                            <Text style={styles.desc}>{profile?.bio || "Adicione uma bio para seu perfil!"}</Text>
                            
                            <View style={styles.profileActions}>
                                <TouchableOpacity style={styles.editProfileButton} onPress={openEditModal}>
                                    <Text style={styles.profileButtonText}>Editar Perfil</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
                                    <Text style={styles.profileButtonText}>Sair</Text>
                                </TouchableOpacity>
                                {/* BOTÃO DE EXCLUIR CONTA ADICIONADO */}
                                <TouchableOpacity style={styles.deleteAccountButton} onPress={handleDeleteAccount}>
                                    <Text style={styles.profileButtonText}>Excluir Conta</Text>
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

        {/* Modal de visualização de imagem */}
        <Modal visible={modalVisible && modalImage && !selectedPost} transparent={true} animationType="fade">
            <View style={styles.modalContainer}>
                <TouchableOpacity style={styles.modalCloseButton} onPress={() => {setModalVisible(false); setModalImage(null);}}>
                    <Text style={styles.modalCloseButtonText}>X</Text>
                </TouchableOpacity>
                <Image source={{ uri: modalImage }} style={styles.modalImage} resizeMode="contain" />
            </View>
        </Modal>
        
        {/* Modal de Comentários */}
        <Modal visible={modalVisible && selectedPost} animationType="slide" transparent>
            <KeyboardAvoidingView
                style={styles.commentModalWrapper}
                behavior={Platform.OS === "ios" ? "padding" : "height"}
            >
                <View style={styles.modalContent}>
                    <View style={styles.modalHeader}>
                        <Text style={styles.modalTitle}>Comentários</Text>
                        <TouchableOpacity onPress={() => { setModalVisible(false); setSelectedPost(null); }}>
                            <Ionicons name="close" size={26} color="#444" />
                        </TouchableOpacity>
                    </View>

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
                                    <Text style={styles.commentTime}>
                                        {formatDistanceToNow(new Date(item.created_at), { locale: ptBR, addSuffix: true })}
                                    </Text>
                                </View>
                            </View>
                        )}
                        ListEmptyComponent={
                            <Text style={styles.noComments}>Nenhum comentário ainda 😶</Text>
                        }
                    />

                    <View style={styles.commentInputContainer}>
                        <TextInput
                            style={styles.commentInput}
                            placeholder="Digite seu comentário..."
                            value={commentText}
                            onChangeText={setCommentText}
                            editable={!!currentUserId} 
                        />
                        <TouchableOpacity onPress={sendComment} disabled={!currentUserId || !commentText.trim()}>
                            <Ionicons 
                                name="send" 
                                size={24} 
                                color={!currentUserId || !commentText.trim() ? "#ccc" : "#5748a8"} 
                            />
                        </TouchableOpacity>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>


        {/* Modal de Edição de Perfil */}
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
    </View>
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
    listContainer: {
        flex: 1,
    },
    listContentContainer: {
        // Garante que o último item não seja cortado pela barra de navegação/gestos
        paddingBottom: Platform.OS === 'ios' ? 30 : 20, 
    },
    headerContainer: {
        backgroundColor: "#fff",
        borderBottomWidth: 1,
        borderBottomColor: "#ddd",
    },
    backgroundWrapper: {
        width: "100%",
        height: 200,
        position: 'relative',
    },
    background: {
        width: "100%",
        height: "100%", 
    },
    changeMediaIcon: {
        position: 'absolute',
        bottom: 10,
        right: 10,
        backgroundColor: 'rgba(0,0,0,0.6)',
        borderRadius: 20,
        padding: 8,
        justifyContent: 'center',
        alignItems: 'center',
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
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
        position: 'relative',
    },
    avatar: {
        width: 180,
        height: 180,
        borderRadius: 175,
    },
    changeAvatarIcon: {
        position: 'absolute',
        bottom: 5,
        right: 5,
        backgroundColor: 'rgba(0,0,0,0.6)',
        borderRadius: 20,
        padding: 8,
    },
    name: {
        fontSize: 22,
        fontWeight: "bold",
        marginTop: 10,
        color: '#5748a8', // Roxo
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
        flexWrap: 'wrap',
        justifyContent: 'center',
    },
    editProfileButton: {
        backgroundColor: "#5748a8",
        paddingVertical: 10,
        paddingHorizontal: 20,
        borderRadius: 18,
        marginHorizontal: 5,
        marginBottom: 10,
    },
    signOutButton: {
        backgroundColor: "#bd7389ff",
        paddingVertical: 10,
        paddingHorizontal: 20,
        borderRadius: 18,
        marginHorizontal: 5,
        marginBottom: 10,
    },
    deleteAccountButton: {
        backgroundColor: "#c0392b", // Vermelho escuro
        paddingVertical: 10,
        paddingHorizontal: 20,
        borderRadius: 18,
        marginHorizontal: 5,
        marginBottom: 10,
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
        backgroundColor: "#5748a8",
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
        borderColor: "#f0f0f0",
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
        backgroundColor: "#5748a8",
        padding: 10,
        borderRadius: 12,
        alignItems: "center",
        flex: 1,
        marginHorizontal: 5,
    },
    pubButton: {
        backgroundColor: "#82c0bc",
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
        backgroundColor: "#ca80c2",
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
        borderRadius: 20,
        padding: 8,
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
        borderColor: "#f0f0f0",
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
        color: '#5748a8',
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
    // Estilos para Likes/Comments
    postStats: {
        flexDirection: 'row',
        paddingVertical: 8,
        borderTopWidth: 1,
        borderTopColor: '#eee',
        marginTop: 10,
        marginBottom: 5,
    },
    statItem: {
        flexDirection: 'row',
        alignItems: 'center',
        marginRight: 15,
    },
    statText: {
        fontSize: 14,
        color: '#555',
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
        backgroundColor: '#5748a8',
        paddingHorizontal: 15,
        paddingVertical: 8,
        borderRadius: 6,
        marginHorizontal: 5,
    },
    deleteBtn: {
        backgroundColor: '#ca80c2',
        paddingHorizontal: 15,
        paddingVertical: 8,
        borderRadius: 6,
        marginHorizontal: 5,
    },
    actionText: {
        color: 'white',
        fontWeight: 'bold',
    },
    // Estilos do Modal de Comentários
    commentModalWrapper: { 
        flex: 1,
        justifyContent: 'flex-end',
        backgroundColor: "rgba(0,0,0,0.4)",
    },
    modalContent: { 
        backgroundColor: "#FFF", 
        borderTopLeftRadius: 20, 
        borderTopRightRadius: 20, 
        maxHeight: "85%", 
        paddingBottom: 10 
    },
    modalHeader: { 
        flexDirection: "row", 
        justifyContent: "space-between", 
        alignItems: "center", 
        padding: 15, 
        borderBottomWidth: 1, 
        borderColor: "#eee" 
    },
    modalTitle: { fontSize: 18, fontWeight: "bold" },
    commentItem: { flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 15, paddingVertical: 8 },
    commentAvatar: { width: 35, height: 35, borderRadius: 17.5, marginRight: 10 },
    commentBubble: { backgroundColor: "#f0f2f5", borderRadius: 10, padding: 8, flex: 1 },
    commentAuthor: { fontWeight: "bold", marginBottom: 2 },
    commentText: { color: "#333" },
    commentTime: { fontSize: 10, color: '#999', alignSelf: 'flex-end', marginTop: 3 },
    noComments: { textAlign: "center", color: "#888", marginVertical: 15 },
    commentInputContainer: { 
        flexDirection: "row", 
        alignItems: "center", 
        padding: 10, 
        borderTopWidth: 1, 
        borderColor: "#eee", 
        backgroundColor: "#fff" 
    },
    commentInput: { 
        flex: 1, 
        backgroundColor: "#f0f2f5", 
        borderRadius: 20, 
        paddingHorizontal: 15, 
        paddingVertical: 8, 
        marginRight: 10 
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
        backgroundColor: '#82c0bc',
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
        backgroundColor: '#ca80c2',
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