import { useState } from 'react';
import { View, Text, TouchableOpacity, Platform, StyleSheet } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import Colors from '../constants/colors';

function formatTime(date) {
  let hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const period = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${String(hours).padStart(2, '0')}:${minutes} ${period}`;
}

function parseValue(value) {
  const m = /^(\d{1,2}):(\d{2})\s?(AM|PM)$/i.exec(value || '');
  const result = new Date();
  if (m) {
    let hours = Number(m[1]) % 12;
    if (/pm/i.test(m[3])) hours += 12;
    result.setHours(hours, Number(m[2]), 0, 0);
  }
  return result;
}

export default function TimeField({ value, onChange, style, placeholder = 'HH:MM AM/PM' }) {
  const [show, setShow] = useState(false);

  function handleChange(event, selectedDate) {
    setShow(Platform.OS === 'ios');
    if (event.type === 'dismissed') return;
    if (selectedDate) onChange(formatTime(selectedDate));
  }

  return (
    <View>
      <TouchableOpacity style={[style, styles.field]} onPress={() => setShow(true)} activeOpacity={0.7}>
        <Text style={value ? styles.valueText : styles.placeholderText}>
          {value || placeholder}
        </Text>
        <Text style={styles.icon}>🕐</Text>
      </TouchableOpacity>
      {show && (
        <DateTimePicker
          value={parseValue(value)}
          mode="time"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={handleChange}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  valueText: { fontSize: 14, color: Colors.textDark },
  placeholderText: { fontSize: 14, color: Colors.textGray },
  icon: { fontSize: 16 },
});
