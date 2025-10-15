import React, { useState, useEffect } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "./lib/supabase";
import { ActivityIndicator, View } from "react-native";

// --- Telas ---
import LoginScreen from "./LoginScreen";
import CadastroScreen from "./CadastroScreen";
import EsqueceuSenha from "./EsqueceuSenha";

import PesquisaScreen from "./PesquisaScreen";
import HomeScreenOng from "./HomeScreenOng";
import ProfileScreen from "./ongs/ProfileScreen";
import VolunteerProfileScreen from "./voluntario/VolunteerProfileScreen";
import ProfileDetailScreen from "./ongs/ProfileDetailScreen";
import NotificationsScreen from "./NotificationsScreen";
// NOVO: Importe a tela que criamos para o feed de seguidores
import FollowingFeedScreen from "./FollowingFeedScreen"; // << ASSUMIMOS QUE ESTE É O CAMINHO

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

/* ------------ Tabs para ONG ------------ */
function OngTabs({ route }) {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarIcon: ({ color, size }) => {
          let iconName;
          if (route.name === "Início") iconName = "home-outline";
          else if (route.name === "Busca") iconName = "search-outline";
          else if (route.name === "Favoritos") iconName = "heart-outline";
          else if (route.name === "Perfil") iconName = "person-outline";
          return <Ionicons name={iconName} size={size} color={color} />;
        },
        tabBarActiveTintColor: "#5cc6ba",
        tabBarInactiveTintColor: "gray",
      })}
    >
      <Tab.Screen name="Início" component={HomeScreenOng} />
      <Tab.Screen name="Busca" component={PesquisaScreen} />
      <Tab.Screen name="Favoritos" component={FollowingFeedScreen} /> 
      <Tab.Screen name="Perfil" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

/* ------------ Tabs para Voluntário ------------ */
function VoluntTabs({ route }) {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarIcon: ({ color, size }) => {
          let iconName;
          if (route.name === "Início") iconName = "home";
          else if (route.name === "Busca") iconName = "search";
          else if (route.name === "Favoritos") iconName = "heart";
          else if (route.name === "Perfil") iconName = "person";
          return <Ionicons name={iconName} size={size} color={color} />;
        },
        tabBarActiveTintColor: "#2980b9",
        tabBarInactiveTintColor: "gray",
      })}
    >
      <Tab.Screen name="Início" component={HomeScreenOng} />
      <Tab.Screen name="Busca" component={PesquisaScreen} />
      {/* CORRIGIDO: Aponta para a nova tela de Feed de Seguidores */}
      <Tab.Screen name="Favoritos" component={FollowingFeedScreen} />
      <Tab.Screen name="Perfil" component={VolunteerProfileScreen} />
    </Tab.Navigator>
  );
}

/* ------------ Navegação principal ------------ */
export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) fetchProfile(session.user.id);
      else setLoading(false);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setSession(session);
        if (session) fetchProfile(session.user.id);
        else {
          setProfile(null);
          setLoading(false);
        }
      }
    );

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  const fetchProfile = async (userId) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, type")
      .eq("id", userId)
      .single();

    if (error) console.error("Erro ao buscar perfil:", error.message);
    else if (data) setProfile(data);
    setLoading(false);
  };

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" color="#5cc6ba" />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {session && session.user && profile ? (
          <>
            {profile.type === "ONG" ? (
              <Stack.Screen name="OngHomeTabs" component={OngTabs} />
            ) : (
              <Stack.Screen name="VoluntHomeTabs" component={VoluntTabs} />
            )}
            
            

            <Stack.Screen
              name="ProfileDetailScreen"
              component={ProfileDetailScreen}
              options={{ headerShown: true, title: "Perfil" }}
            />

            {/* ✅ Tela de notificações */}
            <Stack.Screen
              name="Notifications"
              component={NotificationsScreen}
              options={{
                headerShown: true,
                title: "Notificações",
              }}
            />
          </>
        ) : (
          <>
            <Stack.Screen name="LoginScreen" component={LoginScreen} />
            <Stack.Screen name="CadastroScreen" component={CadastroScreen} />
            <Stack.Screen name="EsqueceuSenha" component={EsqueceuSenha} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}