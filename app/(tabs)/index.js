import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth, db } from '../../services/firebase';
import { notifyStatusChange, registerPushToken } from '../../services/notifications';
import Colors from '../../constants/colors';
import { isDismissedStatus } from '../../constants/reportStatus';

// A notification is really just "report X currently has status Y" — there's
// no separate notifications collection, so "dismissing" one is tracked
// locally per-device as a set of "reportId:status" keys. If the status later
// changes again, that's a new key, so the notification naturally reappears.
function notifKey(c) {
  return `${c.id}:${c.status}`;
}

export default function HomeScreen() {
  const [cases, setCases] = useState([]);
  const [dismissedKeys, setDismissedKeys] = useState(new Set());
  const previousStatuses = useRef(null);
  const uid = auth.currentUser?.uid;

  useEffect(() => {
    if (!uid) return;
    AsyncStorage.getItem(`dismissedNotifications:${uid}`).then((raw) => {
      if (raw) {
        try {
          setDismissedKeys(new Set(JSON.parse(raw)));
        } catch {}
      }
    });
  }, [uid]);

  function persistDismissed(nextSet) {
    setDismissedKeys(nextSet);
    if (uid) AsyncStorage.setItem(`dismissedNotifications:${uid}`, JSON.stringify(Array.from(nextSet)));
  }

  function handleDismissOne(c) {
    const next = new Set(dismissedKeys);
    next.add(notifKey(c));
    persistDismissed(next);
  }

  function handleClearAll() {
    const next = new Set(dismissedKeys);
    visibleNotifications.forEach((c) => next.add(notifKey(c)));
    persistDismissed(next);
  }

  useEffect(() => {
    registerPushToken();
  }, []);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const q = query(collection(db, 'reports'), where('reportedByUid', '==', uid));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

        if (previousStatuses.current) {
          for (const row of rows) {
            const prevStatus = previousStatuses.current.get(row.id);
            if (prevStatus && prevStatus !== row.status && row.status) {
              notifyStatusChange(row.name, row.status);
            }
          }
        }
        previousStatuses.current = new Map(rows.map((r) => [r.id, r.status]));

        setCases(rows);
      },
      (error) => {
        if (error.code !== 'permission-denied') console.warn('Home cases listener error:', error);
      }
    );
    return unsubscribe;
  }, []);

  const [matchesAsMissing, setMatchesAsMissing] = useState([]);
  const [matchesAsSighting, setMatchesAsSighting] = useState([]);

  useEffect(() => {
    const reportIds = cases.map((c) => c.id).slice(0, 30);
    if (reportIds.length === 0) {
      setMatchesAsMissing([]);
      setMatchesAsSighting([]);
      return;
    }
    const unsubA = onSnapshot(
      query(collection(db, 'matches'), where('missingReportId', 'in', reportIds)),
      (snap) => setMatchesAsMissing(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (error) => { if (error.code !== 'permission-denied') console.warn('Matches listener error:', error); }
    );
    const unsubB = onSnapshot(
      query(collection(db, 'matches'), where('sightingReportId', 'in', reportIds)),
      (snap) => setMatchesAsSighting(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (error) => { if (error.code !== 'permission-denied') console.warn('Matches listener error:', error); }
    );
    return () => { unsubA(); unsubB(); };
  }, [cases]);

  const pendingMatches = useMemo(() => {
    const byId = new Map();
    for (const m of [...matchesAsMissing, ...matchesAsSighting]) {
      if (m.status === 'pending') byId.set(m.id, m);
    }
    return Array.from(byId.values());
  }, [matchesAsMissing, matchesAsSighting]);

  const verifiedNotifications = cases.filter((c) => c.status && c.status !== 'submitted');
  const visibleNotifications = verifiedNotifications.filter((c) => !dismissedKeys.has(notifKey(c)));
  const activeCases = cases.filter((c) => !isDismissedStatus(c.status));

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>TraceNet</Text>
          <Text style={styles.headerSub}>Welcome, {auth.currentUser?.displayName || 'User'}</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.bellBtn} onPress={() => router.push('/profile')}>
            <Text style={styles.bellIcon}>👤</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Potential Match Banner */}
        {pendingMatches.length > 0 && (
          <TouchableOpacity
            style={styles.matchBanner}
            onPress={() => router.push(`/match-alert?id=${pendingMatches[0].id}`)}
            activeOpacity={0.85}
          >
            <Text style={styles.matchBannerIcon}>⚠️</Text>
            <View style={styles.matchBannerText}>
              <Text style={styles.matchBannerTitle}>
                {pendingMatches.length} potential match{pendingMatches.length > 1 ? 'es' : ''} found
              </Text>
              <Text style={styles.matchBannerSub}>AI facial match — Review now</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* Quick Actions */}
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => router.push('/(tabs)/report')}
            activeOpacity={0.85}
          >
            <Text style={styles.actionIcon}>📋</Text>
            <Text style={styles.actionLabel}>Report{'\n'}Missing</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnOutline]}
            onPress={() => router.push('/select-missing-case')}
            activeOpacity={0.85}
          >
            <Text style={styles.actionIcon}>🧍</Text>
            <Text style={[styles.actionLabel, styles.actionLabelOutline]}>Found{'\n'}Person</Text>
          </TouchableOpacity>
        </View>

        {/* My Active Cases */}
        <Text style={[styles.sectionTitle, styles.sectionTitleSpaced]}>My Active Cases</Text>
        {activeCases.length === 0 && (
          <Text style={styles.emptyText}>You haven't filed any reports yet.</Text>
        )}
        {activeCases.map((c) => (
          <TouchableOpacity
            key={c.id}
            style={styles.caseCard}
            onPress={() => router.push(`/case-status?id=${c.id}`)}
            activeOpacity={0.8}
          >
            <View style={styles.caseCardTop}>
              <Text style={styles.caseName}>{c.name}{c.age ? `, ${c.age}` : ''}</Text>
              <View style={styles.activeBadge}>
                <Text style={styles.activeBadgeText}>
                  {c.status === 'resolved' ? 'Resolved' : 'Active'}
                </Text>
              </View>
            </View>
            <Text style={styles.caseDetail}>{c.location}</Text>
            <Text style={styles.caseNote}>Status: {c.status || 'submitted'}</Text>
          </TouchableOpacity>
        ))}

        {/* Notifications */}
        <View style={[styles.notifHeaderRow, styles.sectionTitleSpaced]}>
          <Text style={styles.sectionTitle}>Notifications</Text>
          {visibleNotifications.length > 0 && (
            <TouchableOpacity onPress={handleClearAll}>
              <Text style={styles.clearAllText}>Clear All</Text>
            </TouchableOpacity>
          )}
        </View>
        {visibleNotifications.length === 0 && (
          <Text style={styles.emptyText}>No notifications yet.</Text>
        )}
        {visibleNotifications.map((c) => (
          <View key={c.id} style={styles.notifCard}>
            <View style={styles.notifContent}>
              <Text style={styles.notifText}>Your report for {c.name} has been {c.status}</Text>
              <Text style={styles.notifTime}>{c.location}</Text>
            </View>
            <TouchableOpacity
              onPress={() => handleDismissOne(c)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.notifDismiss}>✕</Text>
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    backgroundColor: Colors.navy,
    paddingTop: 52,
    paddingBottom: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 20, fontWeight: '900', color: Colors.white, letterSpacing: 1 },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 2 },
  headerActions: { flexDirection: 'row', gap: 10 },
  bellBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellIcon: { fontSize: 16 },
  scroll: { padding: 16, paddingBottom: 32 },
  matchBanner: {
    backgroundColor: '#FFF3CD',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.warning,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 20,
  },
  matchBannerIcon: { fontSize: 20 },
  matchBannerText: { flex: 1 },
  matchBannerTitle: { fontSize: 13, fontWeight: '800', color: '#8A6D1D' },
  matchBannerSub: { fontSize: 12, color: '#8A6D1D', marginTop: 2 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: Colors.textDark, marginBottom: 10 },
  sectionTitleSpaced: { marginTop: 20 },
  emptyText: { fontSize: 13, color: Colors.textGray, marginBottom: 4 },
  actionsRow: { flexDirection: 'row', gap: 12, marginBottom: 4 },
  actionBtn: {
    flex: 1,
    backgroundColor: Colors.primary,
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
  },
  actionBtnOutline: {
    backgroundColor: Colors.white,
    borderWidth: 1.5,
    borderColor: Colors.primary,
  },
  actionIcon: { fontSize: 26, marginBottom: 8 },
  actionLabel: { fontSize: 14, fontWeight: '800', color: Colors.white, textAlign: 'center' },
  actionLabelOutline: { color: Colors.primary },
  caseCard: {
    backgroundColor: Colors.white,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    elevation: 2,
  },
  caseCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  caseName: { fontSize: 15, fontWeight: '700', color: Colors.textDark },
  activeBadge: { backgroundColor: '#FEE2E2', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  activeBadgeText: { fontSize: 10, fontWeight: '700', color: Colors.danger },
  caseDetail: { fontSize: 12, color: Colors.textGray, marginTop: 4 },
  caseNote: { fontSize: 11, color: Colors.textGray, marginTop: 4 },
  notifHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  clearAllText: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  notifCard: {
    backgroundColor: Colors.white,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    elevation: 1,
  },
  notifContent: { flex: 1 },
  notifText: { fontSize: 13, color: Colors.textDark, fontWeight: '500' },
  notifTime: { fontSize: 11, color: Colors.textGray, marginTop: 3 },
  notifDismiss: { fontSize: 15, color: Colors.textGray, fontWeight: '700', paddingHorizontal: 2 },
});
