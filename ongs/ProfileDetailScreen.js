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
    KeyboardAvoidingView,
    Platform,
} from "react-native";
import { useRoute, useNavigation } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import { supabase } from "../lib/supabase";
import { Video } from "expo-av";
import { Ionicons } from "@expo/vector-icons";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale"; 
import { SafeAreaView } from 'react-native-safe-area-context'; // Importado para controle de safe area

const { width } = Dimensions.get("window");

export default function ProfileDetailScreen() {
    const route = useRoute();
    const navigation = useNavigation();

    const { profileId } = route.params;

    const [profile, setProfile] = useState(null);
    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [sessionUser, setSessionUser] = useState(null);
    const [tab, setTab] = useState("posts");
    const [conteudo, setConteudo] = useState("");
    const [media, setMedia] = useState(null);
    const [msg, setMsg] = useState("");
    const [editingPost, setEditingPost] = useState(null);
    const [modalVisible, setModalVisible] = useState(false); 
    const [modalImage, setModalImage] = useState(null);
    const [isEditModalVisible, setEditModalVisible] = useState(false);
    const [formData, setFormData] = useState({ name: '', bio: '' });

    const [isFollowing, setIsFollowing] = useState(false); 
    const [comments, setComments] = useState([]);
    const [commentText, setCommentText] = useState("");
    const [selectedPost, setSelectedPost] = useState(null);

    const isMyProfile = profile && sessionUser && profile.id === sessionUser.id;
    
    // ===============================================
    // LÓGICA DE NOTIFICAÇÃO E LIKE
    // ===============================================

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
    
    const handleLike = async (post, isLiked) => {
        if (!sessionUser) return Alert.alert("Erro", "Você precisa estar logado para curtir posts!");
        if (isMyProfile) return; 

        const recipientId = post.author?.id || post.author;
        const userId = sessionUser.id;
        const postId = post.id;

        try {
            if (isLiked) {
                const { error } = await supabase
                    .from('likes')
                    .delete()
                    .eq('post_id', postId)
                    .eq('user_id', userId);
                if (error) throw error;
            } else {
                const { error } = await supabase
                    .from('likes')
                    .insert({ post_id: postId, user_id: userId });
                if (error) throw error;
                await createNotification(recipientId, userId, 'like', postId);
            }
            loadData();
        } catch (error) {
            console.error("Erro ao curtir/descurtir:", error);
            Alert.alert("Erro", "Não foi possível completar a ação.");
        }
    };

    const checkIsFollowing = useCallback(async (currentUserId) => {
        if (!currentUserId || !profileId || currentUserId === profileId) return;

        const { data } = await supabase
            .from('followers')
            .select('*')
            .eq('follower_id', currentUserId)
            .eq('followed_id', profileId)
            .maybeSingle();

        setIsFollowing(!!data); 
    }, [profileId]);


    // ===============================================
    // loadData
    // ===============================================
    const loadData = useCallback(async () => {
        if (!profileId) return;
        setLoading(true);

        const { data: { user } } = await supabase.auth.getUser();
        setSessionUser(user);
        const currentUserId = user?.id;

        const { data: profileData, error: profileError } = await supabase
            .from("profiles")
            .select("*")
            .eq("id", profileId)
            .single();

        if (profileError && profileError.code !== 'PGRST116' || !profileData) {
            console.error("Erro ao buscar perfil:", profileError);
            setLoading(false);
            return;
        }
        setProfile(profileData);

        const { data: postsData } = await supabase
            .from("posts")
            .select("id, conteudo, image_url, video_url, created_at, author")
            .eq("author", profileId)
            .order("created_at", { ascending: false });

        const postIds = postsData?.map((p) => p.id) || [];

        const { data: likesData } = await supabase
            .from("likes")
            .select("post_id, user_id")
            .in("post_id", postIds);
            
        const { data: commentsData } = await supabase
            .from("comments")
            .select("post_id, id") 
            .in("post_id", postIds);

        const mergedPosts = postsData.map((post) => ({
            ...post,
            author: profileData,
            likes: likesData.filter(l => l.post_id === post.id),
            comments: commentsData.filter(c => c.post_id === post.id),
        }));

        setPosts(mergedPosts || []);
        
        if (currentUserId) {
            await checkIsFollowing(currentUserId);
        }

        setLoading(false);
    }, [profileId, checkIsFollowing]);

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
    // FUNÇÕES DE COMENTÁRIOS
    // ===============================================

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
        if (!sessionUser) return Alert.alert("Erro", "Faça login para comentar posts!");
        setSelectedPost(post);
        setModalImage(null); // Garante que o modal de imagem está limpo
        setModalVisible(true); 
        fetchComments(post.id); 
    };

    const sendComment = async () => {
        if (!commentText.trim()) return;
        if (!sessionUser) return Alert.alert("Erro", "Faça login para comentar.");
        if (!selectedPost?.id) return Alert.alert("Erro", "Post não selecionado.");

        const recipientId = selectedPost.author?.id;

        try {
            await supabase.from("comments").insert({
                post_id: selectedPost.id,
                user_id: sessionUser.id,
                content: commentText.trim(), 
            });
        
            await createNotification(recipientId, sessionUser.id, 'comment', selectedPost.id);
        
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

    async function handleFollow() {
        if (!sessionUser) return Alert.alert("Erro", "Você precisa estar logado para seguir um perfil.");
        
        try {
            if (isFollowing) {
                await supabase
                    .from('followers')
                    .delete()
                    .eq('follower_id', sessionUser.id)
                    .eq('followed_id', profileId);
                setIsFollowing(false);
                Alert.alert("Sucesso", `Você parou de seguir ${profile.name}.`);
            } else {
                await supabase
                    .from('followers')
                    .insert({
                        follower_id: sessionUser.id,
                        followed_id: profileId 
                    });
                setIsFollowing(true);
                Alert.alert("Sucesso", `Você começou a seguir ${profile.name}!`);
                await createNotification(profileId, sessionUser.id, 'follow');
            }
        } catch (error) {
            console.error("Erro ao seguir/deixar de seguir:", error);
            Alert.alert("Erro", "Não foi possível completar a ação.");
        }
    }

    async function handleSignOut() {
        Alert.alert("Sair", "Tem certeza que deseja deslogar?", [
            { text: "Cancelar", style: "cancel" },
            {
                text: "Sair",
                onPress: async () => {
                    const { error } = await supabase.auth.signOut();
                    if (error) Alert.alert("Erro ao sair", error.message);
                    else navigation.replace("LoginScreen");
                },
            },
        ], { cancelable: true });
    }

    const handleInputChange = (field, value) => {
        setFormData(prevData => ({ ...prevData, [field]: value }));
    };

    const openEditModal = () => {
        if (profile) {
            setFormData({ name: profile.name || '', bio: profile.bio || '' });
            setEditModalVisible(true);
        }
    };

    async function handleUpdateProfile() {
        if (!sessionUser) return;
        const { error } = await supabase.from('profiles').update(formData).eq('id', sessionUser.id);
        if (error) Alert.alert("Erro ao atualizar", error.message);
        else {
            Alert.alert("Sucesso", "Perfil atualizado!");
            setEditModalVisible(false);
            loadData();
        }
    }
    
    async function pickMedia(type) {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
            Alert.alert("Atenção", "Precisamos de acesso à galeria para continuar!");
            return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: type === 'video' ? ImagePicker.MediaType.Videos : ImagePicker.MediaType.Images, 
            allowsEditing: true,
            quality: 0.8,
        });
        if (!result.canceled) {
            setMedia({ uri: result.assets[0].uri, type: type });
        }
    }

    async function uploadMedia(mediaFile, userId) {
        if (!mediaFile) return null;
        
        const isVideo = mediaFile.type === 'video';
        const fileExt = isVideo ? 'mp4' : 'jpg';
        const contentType = isVideo ? 'video/mp4' : 'image/jpeg';
        const bucket = 'image';
        const filePath = `post_${userId}_${Date.now()}.${fileExt}`;

        try {
            const response = await fetch(mediaFile.uri);
            const blob = await response.blob();
            
            const { error } = await supabase.storage.from(bucket).upload(filePath, blob, { contentType, upsert: false });
            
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
        if (!sessionUser) return;
        if (!conteudo && !media) {
            setMsg("Você precisa escrever algo ou selecionar uma mídia.");
            return;
        }
        let mediaUrl = media ? (media.uri.startsWith('http') ? media.uri : await uploadMedia(media, sessionUser.id)) : null;

        if (editingPost) {
            const { error } = await supabase.from("posts").update({
                conteudo,
                image_url: media?.type === 'image' ? mediaUrl : null,
                video_url: media?.type === 'video' ? mediaUrl : null,
            }).eq("id", editingPost.id);
            if (error) setMsg(error.message);
            else {
                setMsg("Post atualizado com sucesso!");
                setEditingPost(null); setConteudo(""); setMedia(null);
            }
        } else {
            const { error } = await supabase.from("posts").insert({
                author: sessionUser.id,
                conteudo,
                image_url: media?.type === 'image' ? mediaUrl : null,
                video_url: media?.type === 'video' ? mediaUrl : null,
            });
            if (error) setMsg(error.message);
            else {
                setMsg("Publicação feita com sucesso!");
                setConteudo(""); setMedia(null);
            }
        }
    }

    function startEditing(post) {
        setEditingPost(post);
        setConteudo(post.conteudo);
        if (post.image_url) setMedia({ uri: post.image_url, type: 'image' });
        else if (post.video_url) setMedia({ uri: post.video_url, type: 'video' });
        else setMedia(null);
    }
    
    // Função deletePost CORRIGIDA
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
                                }
                            }
                        } catch (storageError) {
                            console.error("Erro geral no processamento de exclusão de mídia:", storageError);
                        }
                    }
                    
                    const { error: postError } = await supabase.from("posts").delete().eq("id", postId);
                    if (postError) {
                        setMsg(`Erro ao excluir post: ${postError.message}`);
                    }
                    else {
                        setMsg("Post excluído com sucesso!");
                    }
                },
            },
        ], { cancelable: true });
    }


    if (loading) {
        return <ActivityIndicator size="large" color="#2980b9" style={{ flex: 1, justifyContent: 'center' }} />;
    }

    if (!profile) {
        return (
            <View style={styles.centeredContainer}>
                <Text style={styles.errorText}>Perfil não encontrado</Text>
                <Text style={styles.errorSubText}>O usuário que você está tentando ver pode não existir.</Text>
            </View>
        );
    }

    const fotos = posts.filter(p => p.image_url);
    const videos = posts.filter(p => p.video_url);
    const avisos = posts.filter(p => !p.image_url && !p.video_url);
    const data = tab === "posts" ? posts : tab === "fotos" ? fotos : tab === "videos" ? videos : avisos;
    const numColumns = tab === "fotos" ? 3 : 1;

    // ===============================================
    // RENDERIZAÇÃO DO ITEM DE POST (CURTIR CORRIGIDO)
    // ===============================================
    const renderPostItem = ({ item }) => {
        // Verifica se o usuário da sessão curtiu o post
        const isLiked = sessionUser ? item.likes?.some(like => like.user_id === sessionUser.id) : false;

        return (
            <View style={styles.post}>
                <View style={styles.postHeader}>
                    <Image source={{ uri: item.author?.avatar_url || "https://via.placeholder.com/150" }} style={styles.postAvatar} />
                    <Text style={styles.postAuthor}>{item.author?.name}</Text>
                </View>
                {item.conteudo ? <Text style={styles.postText}>{item.conteudo}</Text> : null}
                {item.image_url && <Image source={{ uri: item.image_url }} style={styles.postImage} />}
                {item.video_url && <Video source={{ uri: item.video_url }} useNativeControls resizeMode="contain" style={styles.postVideo} />}
                
                {/* Contadores de Likes e Comments */}
                <View style={styles.postStats}>
                    {/* BOTÃO DE LIKE AGORA FUNCIONAL */}
                    <TouchableOpacity style={styles.statItem} onPress={() => handleLike(item, isLiked)}>
                        <Ionicons 
                            name={isLiked ? "heart" : "heart-outline"} 
                            size={16} 
                            color={isLiked ? "#e63946" : "#e63946"} 
                            style={{ marginRight: 4 }} 
                        />
                        <Text style={styles.statText}>{item.likes?.length || 0} Curtidas</Text>
                    </TouchableOpacity>
                    
                    <TouchableOpacity style={styles.statItem} onPress={() => handleComment(item)}>
                        <Ionicons name="chatbubble-outline" size={16} color="#3498db" style={{ marginRight: 4 }} />
                        <Text style={styles.statText}>{item.comments?.length || 0} Comentários</Text>
                    </TouchableOpacity>
                </View>
                
                {/* Ações para o próprio usuário */}
                {isMyProfile && (
                    <View style={styles.postActionsContainer}>
                        <TouchableOpacity onPress={() => startEditing(item)} style={styles.editBtn}>
                            <Text style={styles.actionText}>Editar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => deletePost(item.id, item.image_url, item.video_url)} style={styles.deleteBtn}>
                            <Text style={styles.actionText}>Excluir</Text>
                        </TouchableOpacity>
                    </View>
                )}
            </View>
        );
    };

    const renderGridItem = ({ item }) => (
        <TouchableOpacity onPress={() => { setSelectedPost(null); setModalImage(item.image_url); setModalVisible(true); }} style={{ flex: 1 / 3, margin: 2 }}>
            <Image source={{ uri: item.image_url }} style={{ width: "100%", height: 120, borderRadius: 8 }} />
        </TouchableOpacity>
    );
    
    const renderItem = tab === "fotos" ? renderGridItem : renderPostItem;


    return (
        // Envolve o conteúdo principal em SafeAreaView para corrigir o problema de sobreposição
        <SafeAreaView style={{ flex: 1, backgroundColor: "#f0f2f5" }} edges={['left', 'right', 'bottom']}>
            <FlatList
                style={styles.listContainer}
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
                                <View style={[styles.background, { backgroundColor: '#8ddfd4ff' }]} />
                            )}
                            <View style={styles.headerContent}>
                                <View style={styles.avatarContainer}>
                                    <Image source={{ uri: profile?.avatar_url || "https://via.placeholder.com/150" }} style={styles.avatar} />
                                </View>
                                <Text style={styles.name}>{profile?.name}</Text>
                                <Text style={styles.desc}>{profile?.bio || "Este perfil ainda não tem uma bio."}</Text>

                                <View style={styles.profileActions}>
                                    {/* BOTÃO DE FOLLOW/UNFOLLOW */}
                                    {!isMyProfile && sessionUser && (
                                        <TouchableOpacity 
                                            style={[
                                                styles.followButton, 
                                                isFollowing ? styles.unfollowButton : styles.doFollowButton
                                            ]} 
                                            onPress={handleFollow}
                                        >
                                            <Ionicons 
                                                name={isFollowing ? "checkmark-circle-outline" : "person-add-outline"} 
                                                size={18} 
                                                color="white" 
                                                style={{marginRight: 8}}
                                            />
                                            <Text style={styles.profileButtonText}>
                                                {isFollowing ? "Seguindo" : "Seguir"}
                                            </Text>
                                        </TouchableOpacity>
                                    )}

                                    {/* Botões de Edição/Sair (Só aparecem para o próprio usuário) */}
                                    {isMyProfile && (
                                        <>
                                            <TouchableOpacity style={styles.editProfileButton} onPress={openEditModal}>
                                                <Text style={styles.profileButtonText}>Editar Perfil</Text>
                                            </TouchableOpacity>
                                            <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
                                                <Text style={styles.profileButtonText}>Sair</Text>
                                            </TouchableOpacity>
                                        </>
                                    )}
                                </View>
                            </View>
                        </View>

                        <View style={styles.tabs}>
                            {["posts", "fotos", "videos", "avisos"].map(t => (
                                <TouchableOpacity key={t} style={[styles.tab, tab === t && styles.activeTab]} onPress={() => setTab(t)}>
                                    <Text style={[styles.tabText, tab === t && styles.activeTabText]}>{t.charAt(0).toUpperCase() + t.slice(1)}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        {/* Área de nova publicação */}
                        {isMyProfile && tab === "posts" && (
                            <View style={styles.newPost}>
                                <Text style={styles.newPostTitle}>{editingPost ? "Editando Publicação" : "Nova Publicação"}</Text>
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

            {/* MODAL UNIFICADO: Lida com Imagem ou Comentários */}
            <Modal visible={modalVisible} animationType="slide" transparent>
                {(selectedPost && !modalImage) ? (
                    /* Conteúdo de Comentários */
                    <KeyboardAvoidingView
                        style={styles.modalContainer}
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
                                    editable={!!sessionUser} 
                                />
                                <TouchableOpacity onPress={sendComment} disabled={!sessionUser || !commentText.trim()}>
                                    <Ionicons 
                                        name="send" 
                                        size={24} 
                                        color={!sessionUser || !commentText.trim() ? "#ccc" : "#5748a8"} 
                                    />
                                </TouchableOpacity>
                            </View>
                            {/* Adiciona um pequeno espaço para evitar a barra inferior em Android quando o teclado está fechado, pois o Safe Area já está no wrapper principal */}
                            <View style={{ height: Platform.OS === 'ios' ? 0 : 20 }} /> 
                        </View>
                    </KeyboardAvoidingView>
                ) : (modalImage && !selectedPost) ? (
                    /* Conteúdo de Imagem */
                    <View style={styles.imageModalContainer}>
                        <TouchableOpacity style={styles.modalCloseButton} onPress={() => { setModalVisible(false); setModalImage(null); }}>
                            <Text style={styles.modalCloseButtonText}>X</Text>
                        </TouchableOpacity>
                        <Image source={{ uri: modalImage }} style={styles.modalImage} resizeMode="contain" />
                    </View>
                ) : null}
            </Modal>


            {/* Modal de Edição de Perfil */}
            <Modal visible={isEditModalVisible} animationType="slide" onRequestClose={() => setEditModalVisible(false)}>
                <ScrollView style={styles.editModalContainer}>
                    <View style={styles.editModalContent}>
                        <Text style={styles.editModalTitle}>Editar Perfil</Text>
                        <Text style={styles.inputLabel}>Nome</Text>
                        <TextInput style={styles.modalInput} value={formData.name} onChangeText={(text) => handleInputChange('name', text)} />
                        <Text style={styles.inputLabel}>Bio / Descrição</Text>
                        <TextInput style={[styles.modalInput, { height: 100 }]} value={formData.bio} onChangeText={(text) => handleInputChange('bio', text)} multiline />
                        <TouchableOpacity style={styles.saveButton} onPress={handleUpdateProfile}>
                            <Text style={styles.saveButtonText}>Salvar Alterações</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.cancelButton} onPress={() => setEditModalVisible(false)}>
                            <Text style={styles.cancelButtonText}>Cancelar</Text>
                        </TouchableOpacity>
                    </View>
                </ScrollView>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    centeredContainer: { 
        flex: 1, justifyContent: 'center', alignItems: 'center', 
        padding: 20, backgroundColor: '#f5f5f5' 
    },
    errorText: { 
        fontSize: 22, fontWeight: 'bold', color: '#d32f2f', marginBottom: 8 
    },
    errorSubText: { 
        fontSize: 16, color: '#555', textAlign: 'center' 
    },
    listContainer: { flex: 1, backgroundColor: "#f0f2f5" }, 
    headerContainer: { 
        backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#ddd" 
    },
    background: { width: "100%", height: 180 },
    headerContent: { 
        alignItems: "center", padding: 15, marginTop: -105 
    },
    avatarContainer: { 
        borderWidth: 4, borderColor: "white", borderRadius: 179, backgroundColor: 'white' 
    },
    avatar: { width: 180, height: 180, borderRadius: 175 },
    name: { 
        fontSize: 22, fontWeight: "bold", marginTop: 10, color: '#34495e' 
    },
    desc: { 
        fontSize: 14, color: "#666", marginTop: 5, textAlign: "center", paddingHorizontal: 20 
    },

    // BOTÕES DE PERFIL
    profileActions: { flexDirection: "row", marginTop: 20, justifyContent: 'center' },
    followButton: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 24,
        borderRadius: 25,
        marginHorizontal: 5
    },
    doFollowButton: {
        backgroundColor: "#5cc6ba", 
    },
    unfollowButton: {
        backgroundColor: "#8e44ad", 
    },
    editProfileButton: { 
        backgroundColor: "#5748a8", 
        paddingVertical: 12, paddingHorizontal: 24, 
        borderRadius: 25, marginHorizontal: 5 
    },
    signOutButton: { 
        backgroundColor: "#e74c3c", 
        paddingVertical: 12, paddingHorizontal: 24, 
        borderRadius: 25, marginHorizontal: 5 
    },
    profileButtonText: { color: "white", fontWeight: "bold" },

    // TABS
    tabs: { 
        flexDirection: "row", justifyContent: "space-around", 
        backgroundColor: "white", paddingVertical: 12, 
        borderBottomWidth: 1, borderBottomColor: '#ddd' 
    },
    tab: { 
        paddingVertical: 6, paddingHorizontal: 18, 
        borderRadius: 25, backgroundColor: "#eee" 
    },
    activeTab: { backgroundColor: "#5748a8" }, 
    tabText: { fontSize: 15, color: "#666", fontWeight: "600" },
    activeTabText: { color: "white", fontWeight: "bold" },

    // NOVO POST
    newPost: { 
        padding: 15, backgroundColor: "white", 
        margin: 10, borderRadius: 12 
    },
    newPostTitle: { 
        fontSize: 18, fontWeight: "bold", marginBottom: 10, color: '#34495e' 
    },
    input: { 
        backgroundColor: "#f0f2f5", borderRadius: 12, 
        padding: 10, minHeight: 80, textAlignVertical: "top", 
        color: '#34495e' 
    },

    mediaButtonsContainer: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
    imagePickerButton: { 
        backgroundColor: "#5748a8", padding: 12, 
        borderRadius: 15, alignItems: "center", flex: 1, marginHorizontal: 5 
    },
    pubButton: { 
        backgroundColor: "#82c0bc", padding: 12, 
        borderRadius: 15, alignItems: "center", marginTop: 10 
    },
    pubButtonText: { color: "white", fontWeight: "bold" },
    cancelEditButton: { 
        backgroundColor: "#8e44ad", padding: 12, 
        borderRadius: 25, alignItems: "center", marginTop: 8 
    },
    cancelEditText: { color: "white", fontWeight: "bold" },

    // POSTS
    msg: { marginTop: 10, color: "green", textAlign: "center" },
    previewContainer: { position: 'relative', marginTop: 10 },
    preview: { width: "100%", height: 200, borderRadius: 12 },
    removeMediaButton: { 
        position: 'absolute', top: 5, right: 5, 
        backgroundColor: 'rgba(0,0,0,0.6)', 
        borderRadius: 20, width: 30, height: 30, 
        justifyContent: 'center', alignItems: 'center' 
    },
    removeMediaButtonText: { color: 'white', fontWeight: 'bold', fontSize: 16 },

    post: { 
        backgroundColor: "white", marginVertical: 5, marginHorizontal: 10, 
        borderRadius: 12, padding: 15 
    },
    postHeader: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
    postAvatar: { width: 40, height: 40, borderRadius: 20, marginRight: 10 },
    postAuthor: { fontWeight: "bold", color: '#34495e' },
    postText: { marginBottom: 10, lineHeight: 20, color: '#34495e' },
    postImage: { width: "100%", height: 200, borderRadius: 12, marginTop: 5 },
    postVideo: { width: "100%", height: 200, borderRadius: 12, marginTop: 5 },

    // ESTATÍSTICAS E AÇÕES DE POST
    postStats: { 
        flexDirection: 'row', 
        paddingVertical: 8, 
        borderTopWidth: 1, 
        borderTopColor: '#eee', 
        marginTop: 10 
    },
    statItem: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        marginRight: 15 
    },
    statText: { 
        fontSize: 14, 
        color: '#555' 
    },
    postActionsContainer: { 
        flexDirection: 'row', justifyContent: 'flex-end', 
        marginTop: 10, 
        borderTopWidth: 1, 
        borderTopColor: '#eee', 
        paddingTop: 10 
    },
    editBtn: { 
        backgroundColor: '#5748a8', paddingHorizontal: 15, 
        paddingVertical: 8, borderRadius: 5, marginHorizontal: 5 
    },
    deleteBtn: { 
        backgroundColor: '#ca80c2', paddingHorizontal: 15, 
        paddingVertical: 8, borderRadius: 5, marginHorizontal: 5 
    },
    actionText: { color: 'white', fontWeight: 'bold' },

    // MODAL
    modalContainer: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
    imageModalContainer: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(0,0,0,0.9)" },
    modalContent: { 
        backgroundColor: "#FFF", 
        borderTopLeftRadius: 20, 
        borderTopRightRadius: 20, 
        maxHeight: "85%", 
    },
    modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 15, borderBottomWidth: 1, borderColor: "#eee" },
    modalTitle: { fontSize: 18, fontWeight: "bold" },
    commentItem: { flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 15, paddingVertical: 8 },
    commentAvatar: { width: 35, height: 35, borderRadius: 17.5, marginRight: 10 },
    commentBubble: { backgroundColor: "#f0f2f5", borderRadius: 10, padding: 8, flex: 1 },
    commentAuthor: { fontWeight: "bold", marginBottom: 2 },
    commentText: { color: "#333" },
    noComments: { textAlign: "center", color: "#888", marginVertical: 15 },
    commentInputContainer: { 
        flexDirection: "row", alignItems: "center", padding: 10, 
        borderTopWidth: 1, borderColor: "#eee", backgroundColor: "#fff" 
    },
    commentInput: { flex: 1, backgroundColor: "#f0f2f5", borderRadius: 20, paddingHorizontal: 15, paddingVertical: 8, marginRight: 10 },
    modalCloseButton: { position: "absolute", top: 40, right: 20, zIndex: 1 },
    modalCloseButtonText: { color: "white", fontSize: 30 },
    modalImage: { width: '95%', height: '80%' },

    // EDITAR MODAL
    editModalContainer: { flex: 1, paddingTop: 40 },
    editModalContent: { padding: 20 },
    editModalTitle: { fontSize: 24, fontWeight: 'bold', marginBottom: 20, textAlign: 'center', color: '#34495e' },
    inputLabel: { fontSize: 16, color: '#333', marginBottom: 5, marginTop: 10 },
    modalInput: { borderWidth: 1, borderColor: '#ccc', borderRadius: 12, padding: 10, fontSize: 16, marginBottom: 10, color: '#34495e' },
    saveButton: { backgroundColor: '#27ae60', padding: 15, borderRadius: 25, alignItems: 'center', marginTop: 20 },
    saveButtonText: { color: 'white', fontSize: 18, fontWeight: 'bold' },
    cancelButton: { backgroundColor: '#8e44ad', padding: 15, borderRadius: 25, alignItems: 'center', marginTop: 10 },
    cancelButtonText: { color: 'white', fontSize: 18, fontWeight: 'bold' }
});