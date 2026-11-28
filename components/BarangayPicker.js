import { useMemo, useState } from 'react';
import {
  Modal, View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet,
} from 'react-native';
import Colors from '../constants/colors';
import { CEBU_CITY_BARANGAYS } from '../constants/barangays';

export default function BarangayPicker({ visible, selected, onSelect, onClose }) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CEBU_CITY_BARANGAYS;
    return CEBU_CITY_BARANGAYS.filter((b) => b.toLowerCase().includes(q));
  }, [query]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Select Barangay</Text>
        </View>

        <TextInput
          style={styles.search}
          placeholder="Search barangay..."
          placeholderTextColor={Colors.textGray}
          value={query}
          onChangeText={setQuery}
          autoFocus
        />

        <FlatList
          data={filtered}
          keyExtractor={(item) => item}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.row}
              onPress={() => { onSelect(item); onClose(); }}
            >
              <Text style={[styles.rowText, item === selected && styles.rowTextActive]}>
                {item}
              </Text>
              {item === selected && <Text style={styles.check}>✓</Text>}
            </TouchableOpacity>
          )}
          ListEmptyComponent={<Text style={styles.empty}>No matching barangay.</Text>}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.white },
  header: {
    backgroundColor: Colors.primary,
    paddingTop: 52,
    paddingBottom: 16,
    paddingHorizontal: 20,
  },
  closeBtn: { marginBottom: 8 },
  closeText: { color: Colors.white, fontSize: 18, fontWeight: '700' },
  title: { color: Colors.white, fontSize: 18, fontWeight: '800' },
  search: {
    margin: 16,
    marginBottom: 8,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: Colors.textDark,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  rowText: { fontSize: 15, color: Colors.textDark },
  rowTextActive: { color: Colors.primary, fontWeight: '700' },
  check: { color: Colors.primary, fontSize: 16, fontWeight: '800' },
  empty: { textAlign: 'center', color: Colors.textGray, marginTop: 40, fontSize: 14 },
});
