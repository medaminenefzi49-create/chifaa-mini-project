import React, { useState } from 'react';
import { SafeAreaView, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import fr from './src/i18n/fr.json';
import ar from './src/i18n/ar.json';
import AuthScreen from './src/screens/AuthScreen';
import ChatScreen from './src/screens/ChatScreen';
import LibraryScreen from './src/screens/LibraryScreen';
import HealthScreen from './src/screens/HealthScreen';
import DirectoryScreen from './src/screens/DirectoryScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import MyDataScreen from './src/screens/MyDataScreen';

export default function App() {
  const [user, setUser] = useState(null);
  const [lang, setLang] = useState('fr');
  const [tab, setTab] = useState('chat');

  const t = lang === 'fr' ? fr : ar;
  const isRTL = lang === 'ar';

  async function handleLogout() {
    await AsyncStorage.removeItem('chifaa_token');
    setUser(null);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t.appTitle}</Text>
        <TouchableOpacity onPress={() => setLang(lang === 'fr' ? 'ar' : 'fr')}>
          <Text style={styles.langBtn}>{t.switchLang}</Text>
        </TouchableOpacity>
      </View>

      {!user ? (
        <AuthScreen t={t} isRTL={isRTL} onAuthSuccess={setUser} />
      ) : (
        <View style={{ flex: 1 }}>
          <View style={{ flex: 1 }}>
            {tab === 'chat' && <ChatScreen t={t} isRTL={isRTL} />}
            {tab === 'library' && <LibraryScreen t={t} isRTL={isRTL} />}
            {tab === 'health' && <HealthScreen t={t} isRTL={isRTL} />}
            {tab === 'directory' && <DirectoryScreen t={t} isRTL={isRTL} />}
            {tab === 'profile' && (
              <ProfileScreen t={t} onToggleLang={() => setLang(lang === 'fr' ? 'ar' : 'fr')} onLogout={handleLogout} />
            )}
            {tab === 'data' && <MyDataScreen t={t} />}
          </View>

          <View style={styles.tabBar}>
            {[
              ['chat', t.tabChat],
              ['library', t.tabLibrary],
              ['health', t.tabHealth],
              ['directory', t.tabDirectory],
              ['profile', t.tabProfile],
              ['data', t.tabData],
            ].map(([key, label]) => (
              <TouchableOpacity key={key} style={styles.tabItem} onPress={() => setTab(key)}>
                <Text style={[styles.tabText, tab === key && styles.tabActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f7fb' },
  header: { backgroundColor: '#831843', padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '700' },
  langBtn: { color: '#fbcfe8', fontWeight: '700', fontSize: 14 },
  tabBar: { flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderColor: '#e5e7eb', paddingVertical: 10 },
  tabItem: { flex: 1, alignItems: 'center' },
  tabText: { fontSize: 11, color: '#6b7280' },
  tabActive: { color: '#9d174d', fontWeight: '700' },
});
