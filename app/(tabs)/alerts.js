import { useEffect, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity,
  StyleSheet, ScrollView, Alert,
} from 'react-native';
import { router } from 'expo-router';
import { collection, deleteDoc, doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../services/firebase';
import Colors from '../../constants/colors';
import { REPORT_STATUSES, getStatusInfo } from '../../constants/reportStatus';

const SEVERITY_COLORS = {
  high: Colors.danger,
  medium: Colors.warning,
  low: Colors.success,
};

function timeAgo(date) {
  if (!date) return '';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function AlertCard({ item, onPress, onDelete }) {
  return (
    <TouchableOpacity
      style={[styles.card, !item.read && styles.cardUnread]}
      onPress={() => onPress(item)}
      activeOpacity={0.8}
    >
      <View style={[styles.severityBar, { backgroundColor: SEVERITY_COLORS[item.severity] }]} />
      <View style={styles.cardContent}>
        <View style={styles.cardTop}>
          <View style={[styles.typeBadge, { backgroundColor: item.typeColor + '22' }]}>
            <Text style={[styles.typeText, { color: item.typeColor }]}>{item.type}</Text>
          </View>
          <View style={styles.cardTopRight}>
            <Text style={styles.time}>{item.time}</Text>
            {/* TEMP cleanup control — remove after old test reports are purged */}
            <TouchableOpacity
              onPress={() => onDelete(item)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={styles.deleteBtn}
            >
              <Text style={styles.deleteBtnText}>🗑</Text>
            </TouchableOpacity>
          </View>
        </View>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.detail}>{item.detail}</Text>
      </View>
      {!item.read && <View style={styles.unreadDot} />}
    </TouchableOpacity>
  );
}

export default function AlertsScreen() {
  const [reports, setReports] = useState([]);
  const [readIds, setReadIds] = useState(new Set());
  const [filter, setFilter] = useState('All');

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'reports'),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setReports(rows);
      },
      (error) => {
        if (error.code !== 'permission-denied') console.warn('Alerts listener error:', error);
      }
    );
    return unsubscribe;
  }, []);

  const alerts = reports.map((r) => {
    const info = getStatusInfo(r.status);
    return {
      id: r.id,
      reportId: r.id,
      type: info.alertType,
      typeColor: info.alertColor,
      severity: info.severity,
      title: `${r.name}${info.alertVerb}`,
      detail: `${r.location}${r.reportedByName ? ` • Reported by ${r.reportedByName}` : ''}`,
      time: timeAgo(r.createdAt?.toDate?.()),
      read: readIds.has(r.id),
    };
  });

  const unreadCount = alerts.filter((a) => !a.read).length;

  function markRead(item) {
    setReadIds((prev) => new Set(prev).add(item.id));
    router.push(`/case-status?id=${item.reportId}`);
  }

  function markAllRead() {
    setReadIds(new Set(alerts.map((a) => a.id)));
  }

  // TEMP cleanup control — remove after old test reports are purged
  function handleDelete(item) {
    Alert.alert(
      'Delete Permanently?',
      `This will permanently delete "${item.title}". This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteDoc(doc(db, 'reports', item.reportId));
            } catch (e) {
              Alert.alert('Error', 'Could not delete this report. Please try again.');
            }
          },
        },
      ]
    );
  }

  const types = ['All', ...Object.values(REPORT_STATUSES).map((s) => s.alertType)];
  const filtered = filter === 'All' ? alerts : alerts.filter((a) => a.type === filter);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.headerTitle}>Alerts</Text>
            <Text style={styles.headerSub}>
              {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
            </Text>
          </View>
          {unreadCount > 0 && (
            <TouchableOpacity style={styles.markAllBtn} onPress={markAllRead}>
              <Text style={styles.markAllText}>Mark all read</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterList}
        style={styles.filterBar}
      >
        {types.map((item) => (
          <TouchableOpacity
            key={item}
            style={[styles.filterBtn, filter === item && styles.filterBtnActive]}
            onPress={() => setFilter(item)}
          >
            <Text
              style={[styles.filterText, filter === item && styles.filterTextActive]}
              numberOfLines={1}
            >
              {item}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <AlertCard item={item} onPress={markRead} onDelete={handleDelete} />}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <Text style={styles.empty}>No alerts in this category.</Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    backgroundColor: Colors.primary,
    paddingTop: 56,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  headerTitle: { fontSize: 22, fontWeight: '800', color: Colors.white },
  headerSub: { fontSize: 12, color: Colors.primaryLight, marginTop: 4 },
  markAllBtn: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  markAllText: { color: Colors.white, fontSize: 12, fontWeight: '700' },
  filterBar: {
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: Colors.white,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  filterList: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  filterBtn: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterBtnActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterText: { fontSize: 12, color: Colors.textGray, fontWeight: '600' },
  filterTextActive: { color: Colors.white },
  list: { padding: 16, gap: 10, paddingBottom: 32 },
  card: {
    backgroundColor: Colors.white,
    borderRadius: 12,
    flexDirection: 'row',
    overflow: 'hidden',
    elevation: 2,
  },
  cardUnread: { elevation: 4 },
  severityBar: { width: 5 },
  cardContent: { flex: 1, padding: 14 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  cardTopRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  deleteBtn: { padding: 2 },
  deleteBtnText: { fontSize: 14 },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  typeText: { fontSize: 11, fontWeight: '700' },
  time: { fontSize: 11, color: Colors.textGray },
  title: { fontSize: 14, fontWeight: '700', color: Colors.textDark, marginBottom: 4 },
  detail: { fontSize: 12, color: Colors.textGray, lineHeight: 17 },
  unreadDot: {
    width: 10, height: 10, borderRadius: 5,
    backgroundColor: Colors.accent,
    margin: 14, alignSelf: 'flex-start',
  },
  empty: { textAlign: 'center', color: Colors.textGray, marginTop: 40, fontSize: 15 },
});
