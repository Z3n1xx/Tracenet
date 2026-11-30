import { useState, useEffect } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Map, Camera, Marker } from '@maplibre/maplibre-react-native';
import Colors from '../constants/colors';
import { OSM_STYLE, CEBU_CENTER } from '../constants/mapStyle';

export default function LocationPinPicker({ visible, initialCoords, fallbackCenter, onConfirm, onClose }) {
  const [pin, setPin] = useState(initialCoords || null);
  const [mapReady, setMapReady] = useState(false);
  const mapCenter = initialCoords
    ? [initialCoords.longitude, initialCoords.latitude]
    : fallbackCenter || CEBU_CENTER;

  useEffect(() => {
    if (visible) {
      setPin(initialCoords || null);
      setMapReady(false);
    }
  }, [visible]);

  function handlePress(e) {
    const lngLat = e?.lngLat ?? e?.nativeEvent?.lngLat;
    if (!lngLat) return;
    const [lng, lat] = lngLat;
    setPin({ latitude: lat, longitude: lng });
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Drop a Pin</Text>
          <Text style={styles.sub}>Tap the map at the exact location</Text>
        </View>

        <View style={styles.mapWrap}>
          {visible && (
            <Map
              style={styles.map}
              mapStyle={OSM_STYLE}
              onPress={handlePress}
              onDidFinishLoadingMap={() => setMapReady(true)}
              touchRotate={false}
            >
              <Camera
                initialViewState={{
                  center: mapCenter,
                  zoom: initialCoords ? 15 : fallbackCenter ? 15 : 12,
                }}
                minZoom={9}
              />
              {mapReady && pin && (
                <Marker lngLat={[pin.longitude, pin.latitude]}>
                  <View style={styles.pinDot} />
                </Marker>
              )}
            </Map>
          )}
        </View>

        <TouchableOpacity
          style={[styles.confirmBtn, !pin && styles.confirmBtnDisabled]}
          disabled={!pin}
          onPress={() => pin && onConfirm(pin)}
        >
          <Text style={styles.confirmBtnText}>
            {pin ? 'Confirm Pin Location' : 'Tap the map to place a pin'}
          </Text>
        </TouchableOpacity>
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
  sub: { color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: 2 },
  mapWrap: { flex: 1, overflow: 'hidden' },
  map: { flex: 1 },
  pinDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Colors.danger,
    borderWidth: 3,
    borderColor: Colors.white,
    elevation: 3,
  },
  confirmBtn: {
    backgroundColor: Colors.primary,
    paddingVertical: 16,
    alignItems: 'center',
  },
  confirmBtnDisabled: { backgroundColor: Colors.border },
  confirmBtnText: { color: Colors.white, fontSize: 15, fontWeight: '700' },
});
