import { useEffect, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, Image, Alert, ActivityIndicator,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import * as ImagePicker from 'expo-image-picker';
import FaceDetection from '@react-native-ml-kit/face-detection';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { addDoc, collection, doc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../../services/firebase';
import { uploadPhoto } from '../../services/cloudinary';
import Colors from '../../constants/colors';
import { sanitizeName, sanitizeAge, sanitizeHeight } from '../../utils/sanitize';
import { matchBarangay } from '../../constants/barangays';
import { BARANGAY_CENTERS } from '../../constants/barangayCenters';
import BarangayPicker from '../../components/BarangayPicker';
import LocationPinPicker from '../../components/LocationPinPicker';
import DateField from '../../components/DateField';
import TimeField from '../../components/TimeField';

const BODY_BUILDS = ['Slim', 'Average', 'Athletic', 'Heavy'];

export default function ReportScreen() {
  const { type: typeParam, missingId } = useLocalSearchParams();
  return <ReportForm key={typeParam || 'missing'} typeParam={typeParam} missingId={missingId} />;
}

function ReportForm({ typeParam, missingId }) {
  const isSighting = typeParam === 'sighting';
  const [missingCase, setMissingCase] = useState(null);
  const [missingCaseLoading, setMissingCaseLoading] = useState(isSighting && !!missingId);
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState('Female');
  const [height, setHeight] = useState('');
  const [bodyBuild, setBodyBuild] = useState('');
  const [hair, setHair] = useState('');
  const [distinguishingMarks, setDistinguishingMarks] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [barangay, setBarangay] = useState('');
  const [coords, setCoords] = useState(null);
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [showBarangayPicker, setShowBarangayPicker] = useState(false);
  const [showPinPicker, setShowPinPicker] = useState(false);

  useEffect(() => {
    if (!isSighting || !missingId) return;
    const unsubscribe = onSnapshot(
      doc(db, 'reports', missingId),
      (snap) => {
        setMissingCaseLoading(false);
        setMissingCase(snap.exists() ? { id: snap.id, ...snap.data() } : null);
      },
      () => setMissingCaseLoading(false)
    );
    return unsubscribe;
  }, [isSighting, missingId]);

  async function useCurrentLocation() {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Please allow location access in settings.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest,
      });
      const current = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      };
      setCoords(current);

      const [place] = await Location.reverseGeocodeAsync(current);
      // Only trust the match if nothing contradicts it being Cebu City —
      // several PH barangay names repeat across neighboring cities/towns.
      const cityLooksRight = !place?.city || /cebu/i.test(place.city);
      const matched = cityLooksRight
        ? matchBarangay(place?.district || place?.subregion || '')
        : null;
      if (matched) {
        setBarangay(matched);
      } else {
        Alert.alert(
          'Pin set',
          'Pin placed at your current location. Please select your barangay from the list.'
        );
      }
    } catch {
      Alert.alert('Error', 'Could not get your current location. Please drop a pin manually.');
    } finally {
      setLocating(false);
    }
  }

  const MAX_PHOTOS = 3;

  async function checkFace(uri) {
    try {
      const faces = await FaceDetection.detect(uri, { performanceMode: 'fast' });
      if (faces.length === 0) return 'no-face';
      if (faces.length > 1) return 'multiple-faces';
      return 'ok';
    } catch (e) {
      console.warn('Face detection failed:', e.message);
      return 'unknown';
    }
  }

  function addPhotos(uris) {
    const room = MAX_PHOTOS - photos.length;
    const toAdd = uris.slice(0, room).map((uri) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      uri,
      status: 'checking',
    }));
    if (toAdd.length === 0) return;
    setPhotos((prev) => [...prev, ...toAdd]);
    toAdd.forEach((p) => {
      checkFace(p.uri).then((status) => {
        setPhotos((cur) => cur.map((x) => (x.id === p.id ? { ...x, status } : x)));
      });
    });
  }

  function removePhoto(id) {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
  }

  async function pickFromGallery() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow photo access in settings.');
      return;
    }
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) return;
    const multi = room > 1;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: multi,
      selectionLimit: multi ? room : 1,
      allowsEditing: !multi,
      aspect: !multi ? [3, 4] : undefined,
      quality: 0.8,
    });
    if (!result.canceled) addPhotos(result.assets.map((a) => a.uri));
  }

  async function takeFromCamera() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow camera access in settings.');
      return;
    }
    if (photos.length >= MAX_PHOTOS) return;
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [3, 4],
      quality: 0.8,
    });
    if (!result.canceled) addPhotos([result.assets[0].uri]);
  }

  function promptAddPhoto() {
    Alert.alert('Add Photo', undefined, [
      { text: 'Gallery', onPress: pickFromGallery },
      { text: 'Camera', onPress: takeFromCamera },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  // Expo Router tab screens stay mounted in the background, so without this
  // the form's local state (name, photos, pin, etc.) would still hold the
  // last submitted report's data the next time this screen is opened.
  function resetForm() {
    setLastName('');
    setFirstName('');
    setMiddleName('');
    setAge('');
    setSex('Female');
    setHeight('');
    setBodyBuild('');
    setHair('');
    setDistinguishingMarks('');
    setEventDate('');
    setEventTime('');
    setBarangay('');
    setCoords(null);
    setDescription('');
    setPhotos([]);
  }

  async function handleNext() {
    const missingLocation = !barangay || !coords;
    const missingName = !isSighting && !(firstName && lastName);
    if (missingLocation || missingName) {
      const messages = [
        missingLocation && 'select a barangay and drop a pin for the location',
        missingName && 'provide the name',
      ].filter(Boolean);
      Alert.alert('Missing fields', `Please ${messages.join(' and ')}.`);
      return;
    }
    if (isSighting && !missingCase) {
      Alert.alert('No case selected', 'Please go back and select which missing person you saw.');
      return;
    }
    setLoading(true);
    try {
      const uploadResults = await Promise.allSettled(photos.map((p) => uploadPhoto(p.uri)));
      const photoUrls = [];
      let failedCount = 0;
      uploadResults.forEach((r) => {
        if (r.status === 'fulfilled') photoUrls.push(r.value);
        else failedCount += 1;
      });
      if (failedCount > 0) {
        Alert.alert(
          'Some photos failed to upload',
          `${failedCount} of ${photos.length} photo(s) could not be uploaded. The report will be submitted with the rest.`
        );
      }

      const location = `Brgy. ${barangay}, Cebu City`;
      const shared = {
        barangay,
        location,
        latitude: coords.latitude,
        longitude: coords.longitude,
        description,
        photoUrl: photoUrls[0] || null,
        photoUrls,
        reportedByUid: auth.currentUser.uid,
        reportedByName: auth.currentUser.displayName || 'Unknown',
        status: 'submitted',
        flagged: false,
        createdAt: serverTimestamp(),
      };

      const payload = isSighting
        ? {
            ...shared,
            type: 'sighting',
            missingReportId: missingCase.id,
            name: missingCase.name,
            eventDate: eventDate || null,
            eventTime: eventTime || null,
          }
        : {
            ...shared,
            type: 'missing',
            name: [firstName, middleName, lastName].filter(Boolean).join(' ') || 'Unidentified person',
            lastName,
            firstName,
            middleName,
            age: age ? Number(age) : null,
            sex,
            height: height ? Number(height) : null,
            bodyBuild,
            hair,
            distinguishingMarks,
            eventDate: eventDate || null,
            eventTime: eventTime || null,
          };

      const docRef = await addDoc(collection(db, 'reports'), payload);

      resetForm();
      router.back();
      router.push(`/case-status?id=${docRef.id}`);
    } catch (e) {
      Alert.alert('Error', 'Failed to submit report. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (isSighting && !missingId) {
    return (
      <View style={[styles.container, styles.centered]}>
        <Text style={styles.noCaseText}>
          Sighting reports must be linked to a verified missing-person case.
        </Text>
        <TouchableOpacity
          style={styles.nextBtn}
          onPress={() => router.replace('/select-missing-case')}
        >
          <Text style={styles.nextBtnText}>Select a Missing Person</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (isSighting && missingCaseLoading) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator color={Colors.primary} size="large" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {isSighting ? 'Report a Sighting' : 'Report Missing Person'}
        </Text>
        <Text style={styles.stepLabel}>
          {isSighting ? 'Step 1 of 2 — Sighting Details' : 'Step 1 of 3 — Person Details'}
        </Text>
        <View style={styles.progressTrack}>
          <View style={styles.progressFill} />
        </View>
      </View>

      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        enableOnAndroid
        extraScrollHeight={20}
        keyboardShouldPersistTaps="handled"
      >
        {isSighting && missingCase && (
          <View style={styles.linkedCaseCard}>
            {missingCase.photoUrl ? (
              <Image source={{ uri: missingCase.photoUrl }} style={styles.linkedCasePhoto} />
            ) : (
              <View style={[styles.linkedCasePhoto, styles.linkedCasePhotoPlaceholder]}>
                <Text style={styles.linkedCasePhotoText}>👤</Text>
              </View>
            )}
            <View style={styles.linkedCaseInfo}>
              <Text style={styles.linkedCaseLabel}>Reporting a sighting for</Text>
              <Text style={styles.linkedCaseName}>
                {missingCase.name}{missingCase.age ? `, ${missingCase.age}` : ''}
              </Text>
              <Text style={styles.linkedCaseDetail} numberOfLines={1}>{missingCase.location}</Text>
            </View>
          </View>
        )}

        {/* Photo Upload */}
        {photos.length === 0 ? (
          <View style={styles.photoUpload}>
            <View style={styles.uploadIcon}>
              <Text style={styles.uploadIconText}>📷</Text>
            </View>
            <Text style={styles.uploadTitle}>
              {isSighting ? 'Upload a Photo' : 'Upload Recent Photo(s)'}
            </Text>
            <Text style={styles.uploadSub}>
              {isSighting
                ? 'Helps verify the sighting'
                : 'Add 2-3 clear photos — photo quality matters most for AI matching'}
            </Text>
            <View style={styles.uploadBtns}>
              <TouchableOpacity style={styles.uploadBtn} onPress={pickFromGallery}>
                <Text style={styles.uploadBtnText}>Gallery</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.uploadBtn} onPress={takeFromCamera}>
                <Text style={styles.uploadBtnText}>Camera</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.photoRow}>
              {photos.map((p) => (
                <View key={p.id} style={styles.photoTile}>
                  <Image source={{ uri: p.uri }} style={styles.photoThumb} />
                  <TouchableOpacity style={styles.photoRemove} onPress={() => removePhoto(p.id)}>
                    <Text style={styles.photoRemoveText}>✕</Text>
                  </TouchableOpacity>
                  {p.status === 'checking' && (
                    <View style={[styles.photoBadge, styles.photoBadgeNeutral]}>
                      <Text style={styles.photoBadgeText}>Checking...</Text>
                    </View>
                  )}
                  {p.status === 'ok' && (
                    <View style={[styles.photoBadge, styles.photoBadgeOk]}>
                      <Text style={styles.photoBadgeText}>✓ Face detected</Text>
                    </View>
                  )}
                  {p.status === 'no-face' && (
                    <View style={[styles.photoBadge, styles.photoBadgeWarn]}>
                      <Text style={styles.photoBadgeText}>⚠ No face found</Text>
                    </View>
                  )}
                  {p.status === 'multiple-faces' && (
                    <View style={[styles.photoBadge, styles.photoBadgeWarn]}>
                      <Text style={styles.photoBadgeText}>⚠ More than 1 face</Text>
                    </View>
                  )}
                </View>
              ))}
              {photos.length < MAX_PHOTOS && (
                <TouchableOpacity style={styles.addPhotoTile} onPress={promptAddPhoto}>
                  <Text style={styles.addPhotoPlus}>+</Text>
                  <Text style={styles.addPhotoLabel}>Add Photo</Text>
                </TouchableOpacity>
              )}
            </View>
            {photos.some((p) => p.status === 'no-face' || p.status === 'multiple-faces') && (
              <Text style={styles.photoWarning}>
                Try retaking the flagged photo(s) — a single clear face improves AI match accuracy.
              </Text>
            )}
          </>
        )}

        {!isSighting && (
          <>
            {/* Name */}
            <Text style={styles.label}>Last Name</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex. Dela Cruz"
              placeholderTextColor={Colors.textGray}
              value={lastName}
              onChangeText={(v) => setLastName(sanitizeName(v))}
            />

            <Text style={styles.label}>First Name</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex. Juan"
              placeholderTextColor={Colors.textGray}
              value={firstName}
              onChangeText={(v) => setFirstName(sanitizeName(v))}
            />

            <Text style={styles.label}>Middle Name (optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex. Santos"
              placeholderTextColor={Colors.textGray}
              value={middleName}
              onChangeText={(v) => setMiddleName(sanitizeName(v))}
            />

            {/* Age + Gender */}
            <View style={styles.rowFields}>
              <View style={styles.rowFieldHalf}>
                <Text style={styles.label}>Age</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ex. 34"
                  placeholderTextColor={Colors.textGray}
                  value={age}
                  onChangeText={(v) => setAge(sanitizeAge(v))}
                  keyboardType="number-pad"
                />
              </View>
              <View style={styles.rowFieldHalf}>
                <Text style={styles.label}>Gender</Text>
                <View style={styles.sexRow}>
                  {['Male', 'Female'].map((s) => (
                    <TouchableOpacity
                      key={s}
                      style={[styles.sexBtn, sex === s && styles.sexBtnActive]}
                      onPress={() => setSex(s)}
                    >
                      <Text style={[styles.sexBtnText, sex === s && styles.sexBtnTextActive]}>{s}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </View>

            {/* Height */}
            <Text style={styles.label}>Height (cm)</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex. 165"
              placeholderTextColor={Colors.textGray}
              value={height}
              onChangeText={(v) => setHeight(sanitizeHeight(v))}
              keyboardType="number-pad"
            />

            {/* Body Build */}
            <Text style={styles.label}>Body Build</Text>
            <View style={styles.chipRow}>
              {BODY_BUILDS.map((b) => (
                <TouchableOpacity
                  key={b}
                  style={[styles.chip, bodyBuild === b && styles.chipActive]}
                  onPress={() => setBodyBuild(bodyBuild === b ? '' : b)}
                >
                  <Text style={[styles.chipText, bodyBuild === b && styles.chipTextActive]}>{b}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Hair (color, length, style)</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex. Black, short, straight"
              placeholderTextColor={Colors.textGray}
              value={hair}
              onChangeText={setHair}
            />

            <Text style={styles.label}>Distinguishing Marks (optional)</Text>
            <TextInput
              style={[styles.input, styles.textarea]}
              placeholder="Ex. Scar on left cheek, mole near right eyebrow, tattoo on forearm..."
              placeholderTextColor={Colors.textGray}
              value={distinguishingMarks}
              onChangeText={setDistinguishingMarks}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
          </>
        )}

        {/* Date + Time */}
        <View style={styles.rowFields}>
          <View style={styles.rowFieldHalf}>
            <Text style={styles.label}>
              {isSighting ? 'Date of Sighting' : 'Date Last Seen'}
            </Text>
            <DateField
              value={eventDate}
              onChange={setEventDate}
              style={styles.input}
              defaultDate={new Date()}
            />
          </View>
          <View style={styles.rowFieldHalf}>
            <Text style={styles.label}>
              {isSighting ? 'Time of Sighting' : 'Time Last Seen'}
            </Text>
            <TimeField value={eventTime} onChange={setEventTime} style={styles.input} />
          </View>
        </View>

        {/* Location */}
        <View style={styles.labelRow}>
          <Text style={styles.label}>
            {isSighting ? 'Where Was the Person Seen' : 'Last Known Location'}
          </Text>
          <TouchableOpacity onPress={useCurrentLocation} disabled={locating}>
            <Text style={styles.useLocationText}>
              {locating ? 'Locating...' : '📍 Use current location'}
            </Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity style={styles.selectBox} onPress={() => setShowBarangayPicker(true)}>
          <Text style={[styles.selectBoxText, !barangay && styles.selectBoxPlaceholder]}>
            {barangay ? `Brgy. ${barangay}` : 'Select barangay'}
          </Text>
          <Text style={styles.selectBoxChevron}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.selectBox} onPress={() => setShowPinPicker(true)}>
          <Text style={[styles.selectBoxText, !coords && styles.selectBoxPlaceholder]}>
            {coords
              ? `📍 Pin set (${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)})`
              : 'Drop a pin on the map'}
          </Text>
          <Text style={styles.selectBoxChevron}>›</Text>
        </TouchableOpacity>

        {/* Description */}
        <Text style={styles.label}>
          {isSighting ? 'Description of Person Seen' : 'Clothing Description'}
        </Text>
        <TextInput
          style={[styles.input, styles.textarea]}
          placeholder="Ex. White blouse, blue jeans, wearing eyeglasses..."
          placeholderTextColor={Colors.textGray}
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
        />

        <TouchableOpacity
          style={[styles.nextBtn, loading && styles.nextBtnDisabled]}
          onPress={handleNext}
          disabled={loading}
        >
          <Text style={styles.nextBtnText}>
            {loading ? 'Submitting...' : isSighting ? 'Submit Sighting Report →' : 'Submit Report →'}
          </Text>
        </TouchableOpacity>
      </KeyboardAwareScrollView>

      <BarangayPicker
        visible={showBarangayPicker}
        selected={barangay}
        onSelect={(b) => {
          if (b !== barangay) setCoords(null);
          setBarangay(b);
        }}
        onClose={() => setShowBarangayPicker(false)}
      />
      <LocationPinPicker
        visible={showPinPicker}
        initialCoords={coords}
        fallbackCenter={barangay ? BARANGAY_CENTERS[barangay] : undefined}
        onConfirm={(pin) => { setCoords(pin); setShowPinPicker(false); }}
        onClose={() => setShowPinPicker(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  centered: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  noCaseText: {
    fontSize: 14,
    color: Colors.textGray,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  linkedCaseCard: {
    backgroundColor: Colors.white,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 2,
  },
  linkedCasePhoto: { width: 48, height: 60, borderRadius: 8, backgroundColor: Colors.border },
  linkedCasePhotoPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  linkedCasePhotoText: { fontSize: 20 },
  linkedCaseInfo: { flex: 1, marginLeft: 12 },
  linkedCaseLabel: { fontSize: 11, color: Colors.textGray, fontWeight: '600' },
  linkedCaseName: { fontSize: 15, fontWeight: '700', color: Colors.textDark, marginTop: 2 },
  linkedCaseDetail: { fontSize: 12, color: Colors.textGray, marginTop: 2 },
  header: {
    backgroundColor: Colors.primary,
    paddingTop: 52,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  backBtn: { marginBottom: 4 },
  backText: { fontSize: 26, color: Colors.white, fontWeight: '400' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: Colors.white },
  stepLabel: { fontSize: 12, color: 'rgba(255,255,255,0.75)', marginTop: 4, marginBottom: 10 },
  progressTrack: {
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.25)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    width: '33%',
    height: '100%',
    backgroundColor: Colors.white,
    borderRadius: 2,
  },
  scroll: { padding: 16, paddingBottom: 200 },
  photoUpload: {
    backgroundColor: Colors.white,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderStyle: 'dashed',
    padding: 20,
    alignItems: 'center',
    marginBottom: 20,
    minHeight: 160,
    justifyContent: 'center',
  },
  uploadIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  uploadIconText: { fontSize: 24 },
  uploadTitle: { fontSize: 15, fontWeight: '700', color: Colors.textDark, marginBottom: 4 },
  uploadSub: { fontSize: 12, color: Colors.textGray, textAlign: 'center', marginBottom: 14 },
  uploadBtns: { flexDirection: 'row', gap: 10 },
  uploadBtn: {
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  uploadBtnText: { fontSize: 13, color: Colors.primary, fontWeight: '700' },
  photoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 8 },
  photoTile: { width: 104, alignItems: 'center' },
  photoThumb: { width: 104, height: 130, borderRadius: 10, backgroundColor: Colors.border },
  photoRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoRemoveText: { color: Colors.white, fontSize: 11, fontWeight: '800' },
  photoBadge: {
    marginTop: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    width: '100%',
  },
  photoBadgeNeutral: { backgroundColor: Colors.border },
  photoBadgeOk: { backgroundColor: '#DCFCE7' },
  photoBadgeWarn: { backgroundColor: '#FEE2E2' },
  photoBadgeText: { fontSize: 10, fontWeight: '700', color: Colors.textDark, textAlign: 'center' },
  addPhotoTile: {
    width: 104,
    height: 130,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPhotoPlus: { fontSize: 28, color: Colors.primary, fontWeight: '300' },
  addPhotoLabel: { fontSize: 11, color: Colors.primary, fontWeight: '700', marginTop: 2 },
  photoWarning: { fontSize: 12, color: Colors.danger, marginBottom: 14, lineHeight: 17 },
  label: { fontSize: 13, fontWeight: '600', color: Colors.textDark, marginBottom: 6 },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  useLocationText: { fontSize: 12, color: Colors.primary, fontWeight: '700' },
  input: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 13,
    fontSize: 14,
    color: Colors.textDark,
    marginBottom: 14,
  },
  textarea: { height: 100, textAlignVertical: 'top' },
  selectBox: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 13,
    marginBottom: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  selectBoxText: { fontSize: 14, color: Colors.textDark, flexShrink: 1 },
  selectBoxPlaceholder: { color: Colors.textGray },
  selectBoxChevron: { fontSize: 18, color: Colors.textGray, fontWeight: '700' },
  rowFields: { flexDirection: 'row', gap: 12 },
  rowFieldHalf: { flex: 1 },
  sexRow: { flexDirection: 'row', gap: 8 },
  sexBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: Colors.white,
  },
  sexBtnActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryLight },
  sexBtnText: { fontSize: 14, fontWeight: '600', color: Colors.textGray },
  sexBtnTextActive: { color: Colors.primary },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: {
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: Colors.white,
  },
  chipActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryLight },
  chipText: { fontSize: 13, fontWeight: '600', color: Colors.textGray },
  chipTextActive: { color: Colors.primary },
  nextBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  nextBtnDisabled: { opacity: 0.6 },
  nextBtnText: { color: Colors.white, fontSize: 15, fontWeight: '700' },
});
