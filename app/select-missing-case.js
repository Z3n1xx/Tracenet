import { useEffect, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList, Image, StyleSheet,
} from 'react-native';
import { router } from 'expo-router';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../services/firebase';
import Colors from '../constants/colors';
import { isOpenForSighting } from '../constants/reportStatus';

export default function SelectMissingCaseScreen() {
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'reports'),
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((r) => r.type !== 'sighting' && isOpenForSighting(r.status));
        rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setCases(rows);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        if (error.code !== 'permission-denied') console.warn('Select case listener error:', error);
      }
    );
    return unsubscribe;
  }, []);

  const filtered = cases.filter((c) =>
    (c.name || '').toLowerCase().includes(query.trim().toLowerCase())
  );

  function selectCase(item) {
    router.push(`/(tabs)/report?type=sighting&missingId=${item.id}`);
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Who Did You See?</Text>
        <Text style={styles.headerSub}>Select the verified missing person you spotted</Text>
      </View>

      <TextInput
        style={styles.search}
        placeholder="Search by name..."
        placeholderTextColor={Colors.textGray}
        value={query}
        onChangeText={setQuery}
      />

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.card} onPress={() => selectCase(item)} activeOpacity={0.8}>
            {item.photoUrl ? (
              <Image source={{ uri: item.photoUrl }} style={styles.photo} />
            ) : (
              <View style={[styles.photo, styles.photoPlaceholder]}>
                <Text style={styles.photoPlaceholderText}>👤</Text>
              </View>
            )}
            <View style={styles.cardInfo}>
              <Text style={styles.name}>{item.name}{item.age ? `, ${item.age}` : ''}</Text>
              <Text style={styles.detail} numberOfLines={1}>{item.location}</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {loading
              ? 'Loading...'
              : 'No verified missing-person cases right now. Check back later, or use "Report Missing" if you need to file a new case.'}
          </Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    backgroundColor: Colors.primary,
    paddingTop: 52,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  backBtn: { marginBottom: 4 },
  backText: { fontSize: 16, color: 'rgba(255,255,255,0.85)' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: Colors.white },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.75)', marginTop: 4 },
  search: {
    margin: 16,
    marginBottom: 8,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: Colors.textDark,
  },
  list: { padding: 16, paddingTop: 8, paddingBottom: 32 },
  card: {
    backgroundColor: Colors.white,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 2,
  },
  photo: { width: 52, height: 64, borderRadius: 8, backgroundColor: Colors.border },
  photoPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  photoPlaceholderText: { fontSize: 22 },
  cardInfo: { flex: 1, marginLeft: 12 },
  name: { fontSize: 15, fontWeight: '700', color: Colors.textDark },
  detail: { fontSize: 12, color: Colors.textGray, marginTop: 2 },
  chevron: { fontSize: 20, color: Colors.textGray, fontWeight: '700' },
  empty: { textAlign: 'center', color: Colors.textGray, marginTop: 40, fontSize: 14, lineHeight: 20, paddingHorizontal: 20 },
});
