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
    Platform,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import { supabase } from "../lib/supabase";
import { Buffer } from "buffer";
import { Video } from "expo-av";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";

const screenWidth = Dimensions.get("window").width;

export default function ProfileScreen() {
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
        address: '',
        phone: '',
        ong_category: ''
    });

    // Função genérica de upload para posts, avatar e background
    const uploadMedia = useCallback(async (mediaFile, userId, type) => {
        if (!mediaFile) return null;
        try {
            const isVideo = mediaFile.type === 'video';
            const fileExt = isVideo ? 'mp4' : 'jpg';
            const contentType = isVideo ? 'video/mp4' : 'image/jpeg';
            const bucket = 'image';
            const prefix = type === 'avatar' ? 'avatar' : type === 'background' ? 'background' : 'post';
            const filePath = `${prefix}_${userId}_${Date.now()}.${fileExt}`;
            
            // Converte URI para ArrayBuffer (necessário para o upload do Supabase/RN)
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

    const loadData = useCallback(async () => {
        setLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            navigation.replace("LoginScreen");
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
        
        if (!profileData || profileData.type !== 'ONG') {
            setLoading(false);
            return;
        }

        const { data: postsData } = await supabase
            .from("posts")
            .select("*, author:profiles(name, avatar_url)")
            .eq("author", user.id)
            .order("created_at", { ascending: false });
            
        setPosts(postsData || []);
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
    // FUNÇÕES DE AÇÃO DO PERFIL (Sair/Excluir)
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
            "Tem certeza absoluta que deseja excluir sua conta ONG? TODOS os seus dados e posts serão PERDIDOS PERMANENTEMENTE. Esta ação não pode ser desfeita.",
            [
                { text: "Cancelar", style: "cancel" },
                {
                    text: "Excluir Permanentemente",
                    style: "destructive",
                    onPress: async () => {
                        setLoading(true);
                        try {
                            // Tenta chamar a função RPC (Stored Procedure) se ela existir no banco.
                            // Esta é a forma mais segura de deletar o usuário de auth.users.
                            const { error: rpcError } = await supabase.rpc('delete_self_user');

                            if (!rpcError) {
                                // Se a função RPC funcionou, o usuário e todos os dados em cascata foram deletados.
                                await supabase.auth.signOut();
                                Alert.alert("Conta Excluída", "Sua conta foi excluída com sucesso!");
                                navigation.replace("LoginScreen");
                                return;
                            }
                            
                            // SE o RPC falhar ou não existir, faz a exclusão manual (requer RLS)
                            console.warn("RPC 'delete_self_user' falhou ou não existe. Tentando exclusão manual.");
                            
                            // 1. Excluir LIKES, COMENTÁRIOS e SEGUIDORES (Dados dependentes)
                            await supabase.from("likes").delete().eq("user_id", user.id);
                            await supabase.from("comments").delete().eq("user_id", user.id);
                            await supabase.from("followers").delete().or(`follower_id.eq.${user.id},followed_id.eq.${user.id}`);

                            // 2. Excluir POSTS e sua mídia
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
                                        } catch (storageError) {
                                            console.error("Aviso: Falha ao remover mídia de postagem:", storageError);
                                        }
                                    }
                                }
                            }
                            
                            // Deleta os registros de posts
                            await supabase.from("posts").delete().eq("author", user.id);

                            // 3. Excluir o PERFIL (tabela profiles)
                            const { error: deleteProfileError } = await supabase.from("profiles").delete().eq("id", user.id);

                            if (deleteProfileError) {
                                console.error("Erro ao excluir perfil. Pode haver restrições RLS/FK. Finalizando.");
                                throw new Error("Não foi possível apagar o registro principal do perfil.");
                            }
    
                            // 4. Força o logout (O registro auth.users PERMANECERÁ, a menos que você tenha configurado a cascata)
                            await supabase.auth.signOut();
                            
                            Alert.alert(
                                "Dados Excluídos",
                                "Todos os seus dados foram removidos, mas o registro de autenticação (e-mail/senha) pode persistir no Supabase (restrição de segurança)."
                            );
                            navigation.replace("LoginScreen");

                        } catch (error) {
                            console.error("Erro durante a exclusão:", error);
                            Alert.alert("Erro", "Não foi possível excluir a conta. Certifique-se de que o RLS e a função RPC estão configurados.");
                        } finally {
                            setLoading(false);
                        }
                    },
                },
            ]
        );
    }

    // ===============================================
    // FUNÇÕES DE EDIÇÃO E MÍDIA
    // ===============================================

    const handleInputChange = (field, value) => {
        setFormData(prevData => ({ ...prevData, [field]: value }));
    };

    const openEditModal = () => {
        if (profile) {
            setFormData({
                name: profile.name || '',
                bio: profile.bio || '',
                address: profile.address || '',
                phone: profile.phone || '',
                ong_category: profile.ong_category || ''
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

    // FUNÇÃO deletePost CORRIGIDA para exclusão robusta de mídia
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
                    
                    // Exclui o registro do post do banco de dados (Ação Principal)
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
        return <ActivityIndicator size="large" color="#8E44AD" style={{flex: 1, justifyContent: 'center'}} />;
    }
    
    if (!profile || profile.type !== 'ONG') {
        return (
            <View style={styles.centeredContainer}>
                <Text style={styles.errorText}>Acesso Negado</Text>
                <Text style={styles.errorSubText}>Esta página é exclusiva para perfis de ONGs.</Text>
                <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
                    <Text style={styles.profileButtonText}>Sair</Text>
                </TouchableOpacity>
            </View>
        );
    }

    return (
    <View style={styles.container}>
        <FlatList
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
                                <View style={[styles.background, { backgroundColor: '#82c0bc' }]} />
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
                            <Text style={styles.desc}>{profile?.bio || "Adicione uma bio para sua ONG!"}</Text>
                            
                            {profile?.type === 'ONG' && (
                                <View style={styles.ongDetailsContainer}>
                                    {profile.ong_category && <Text style={styles.ongDetailText}>Categoria: {profile.ong_category}</Text>}
                                    {profile.address && <Text style={styles.ongDetailText}>Endereço: {profile.address}</Text>}
                                    {profile.phone && <Text style={styles.ongDetailText}>Contato: {profile.phone}</Text>}
                                </View>
                            )}

                            <View style={styles.profileActions}>
                                <TouchableOpacity style={styles.detailsButton} onPress={openEditModal}>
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
        <Modal visible={modalVisible} transparent={true} animationType="fade">
            <View style={styles.modalContainer}>
                <TouchableOpacity style={styles.modalCloseButton} onPress={() => {setModalVisible(false); setModalImage(null);}}>
                    <Text style={styles.modalCloseButtonText}>X</Text>
                </TouchableOpacity>
                <Image source={{ uri: modalImage }} style={styles.modalImage} resizeMode="contain" />
            </View>
        </Modal>

        {/* Modal de Edição de Perfil */}
        <Modal visible={isEditModalVisible} animationType="slide" onRequestClose={() => setEditModalVisible(false)}>
            <ScrollView style={styles.editModalContainer}>
                <View style={styles.editModalContent}>
                    <Text style={styles.editModalTitle}>Editar Perfil da ONG</Text>
                    
                    <Text style={styles.inputLabel}>Nome da ONG</Text>
                    <TextInput style={styles.modalInput} value={formData.name} onChangeText={(text) => handleInputChange('name', text)} />
                    
                    <Text style={styles.inputLabel}>Bio / Descrição</Text>
                    <TextInput style={[styles.modalInput, {height: 100}]} value={formData.bio} onChangeText={(text) => handleInputChange('bio', text)} multiline />
                    
                    <Text style={styles.inputLabel}>Endereço</Text>
                    <TextInput style={styles.modalInput} value={formData.address} onChangeText={(text) => handleInputChange('address', text)} />

                    <Text style={styles.inputLabel}>Telefone de Contato</Text>
                    <TextInput style={styles.modalInput} value={formData.phone} onChangeText={(text) => handleInputChange('phone', text)} keyboardType="phone-pad" />
                    
                    <Text style={styles.inputLabel}>Categoria (Ex: Educação, Saúde)</Text>
                    <TextInput style={styles.modalInput} value={formData.ong_category} onChangeText={(text) => handleInputChange('ong_category', text)} />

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
        marginBottom: 20,
    },
    container: {
        flex: 1,
        backgroundColor: "#f0f2f5",
    },
    // Adiciona padding inferior ao conteúdo do FlatList para evitar sobreposição da barra inferior
    listContentContainer: {
        paddingBottom: Platform.OS === 'ios' ? 0 : 20, // Ajuste para Android se necessário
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
        width: 200,
        height: 200,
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
    },
    desc: {
        fontSize: 14,
        color: "#666",
        marginTop: 5,
        textAlign: "center",
        paddingHorizontal: 20,
    },
    ongDetailsContainer: {
        marginTop: 15,
        alignItems: 'center',
        backgroundColor: '#f9f9f9',
        padding: 10,
        borderRadius: 8,
        width: '90%',
    },
    ongDetailText: {
        fontSize: 14,
        color: '#333',
        marginBottom: 5,
    },
    profileActions: {
        flexDirection: "row",
        marginTop: 20,
        flexWrap: 'wrap',
        justifyContent: 'center',
    },
    detailsButton: {
        backgroundColor: "#5cc6ba",
        paddingVertical: 10,
        paddingHorizontal: 20,
        borderRadius: 15,
        marginHorizontal: 5,
        marginBottom: 10,
    },
    signOutButton: {
        backgroundColor: "#e74c3c",
        paddingVertical: 10,
        paddingHorizontal: 20,
        borderRadius: 15,
        marginHorizontal: 5,
        marginBottom: 10,
    },
    deleteAccountButton: {
        backgroundColor: "#c0392b",
        paddingVertical: 10,
        paddingHorizontal: 20,
        borderRadius: 15,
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
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#ddd'
    },
    tab: {
        paddingBottom: 5,
    },
    activeTab: {
        borderBottomWidth: 2,
        borderBottomColor: "#5cc6ba",
    },
    tabText: {
        fontSize: 16,
        color: "#666",
    },
    activeTabText: {
        color: "#5cc6ba",
        fontWeight: "bold",
    },
    newPost: {
        padding: 15,
        backgroundColor: "white",
        margin: 10,
        borderRadius: 8,
    },
    newPostTitle: {
        fontSize: 18,
        fontWeight: "bold",
        marginBottom: 10,
    },
    input: {
        backgroundColor: "#f0f2f5",
        borderRadius: 5,
        padding: 10,
        minHeight: 80,
        textAlignVertical: "top",
    },
    mediaButtonsContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: 10,
    },
    imagePickerButton: {
        backgroundColor: "#7784ceff",
        padding: 10,
        borderRadius: 15,
        alignItems: "center",
        flex: 1,
        marginHorizontal: 5,
    },
    pubButton: {
        backgroundColor: "#66c7c7ff",
        padding: 12,
        borderRadius: 15,
        alignItems: "center",
        marginTop: 10,
    },
    pubButtonText: {
        color: "white",
        fontWeight: "bold",
    },
    cancelEditButton: {
        backgroundColor: "#e74c3c",
        padding: 10,
        borderRadius: 15,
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
        borderRadius: 5,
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
        borderRadius: 8,
        padding: 15,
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
    },
    postText: {
        marginBottom: 10,
        lineHeight: 20,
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
        backgroundColor: '#6f7ebdff',
        paddingHorizontal: 15,
        paddingVertical: 8,
        borderRadius: 5,
        marginHorizontal: 5,
    },
    deleteBtn: {
        backgroundColor: '#e74c3c',
        paddingHorizontal: 15,
        paddingVertical: 8,
        borderRadius: 5,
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
        paddingTop: Platform.OS === 'android' ? 0 : 40,
    },
    editModalContent: {
        padding: 20,
    },
    editModalTitle: {
        fontSize: 24,
        fontWeight: 'bold',
        marginBottom: 20,
        textAlign: 'center',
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
        borderRadius: 5,
        padding: 10,
        fontSize: 16,
        marginBottom: 10,
    },
    saveButton: {
        backgroundColor: '#27ae60',
        padding: 15,
        borderRadius: 15,
        alignItems: 'center',
        marginTop: 20,
    },
    saveButtonText: {
        color: 'white',
        fontSize: 18,
        fontWeight: 'bold',
    },
    cancelButton: {
        backgroundColor: '#bdc3c7',
        padding: 15,
        borderRadius: 15,
        alignItems: 'center',
        marginTop: 10,
    },
    cancelButtonText: {
        color: 'white',
        fontSize: 18,
        fontWeight: 'bold',
    }
});