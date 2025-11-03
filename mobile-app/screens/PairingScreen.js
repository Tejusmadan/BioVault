import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Animated,
} from 'react-native';
import { BarCodeScanner } from 'expo-barcode-scanner';
import * as Device from 'expo-device';
import BiometricPrompt from '../components/BiometricPrompt';
import { api } from '../utils/api';

/**
 * PairingScreen Component
 * Handles QR code scanning and device pairing with biometric authentication
 */
const PairingScreen = ({ route, navigation }) => {
  const [hasPermission, setHasPermission] = useState(null);
  const [scanned, setScanned] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [pairingCode, setPairingCode] = useState('');
  const [sessionId, setSessionId] = useState(null);
  const [showBiometric, setShowBiometric] = useState(false);
  const [loading, setLoading] = useState(false);
  const fadeAnim = new Animated.Value(0);

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();
  }, []);

  const requestCameraPermission = async () => {
    const { status } = await BarCodeScanner.requestPermissionsAsync();
    setHasPermission(status === 'granted');
    if (status !== 'granted') {
      Alert.alert(
        'Permission Required',
        'Camera access is required to scan QR codes for pairing.',
        [{ text: 'OK' }]
      );
    }
  };

  const handleStartScanning = async () => {
    if (hasPermission === null) {
      await requestCameraPermission();
    }
    if (hasPermission === false) {
      Alert.alert('Error', 'Camera permission denied.');
      return;
    }
    setScanning(true);
    setScanned(false);
  };

  const handleBarCodeScanned = async ({ type, data }) => {
    if (scanned) return;

    setScanned(true);
    setScanning(false);

    try {
      // Parse QR code data
      let pairingData;
      try {
        pairingData = JSON.parse(data);
      } catch {
        // If not JSON, treat as plain pairing code
        pairingData = { code: data };
      }

      const code = pairingData.code || pairingData.pairingCode || data;
      setPairingCode(code);

      // Verify the pairing code
      await verifyAndPair(code);
    } catch (error) {
      console.error('Error processing QR code:', error);
      Alert.alert(
        'Invalid QR Code',
        'The scanned QR code is not valid for BioVault pairing.',
        [
          {
            text: 'Scan Again',
            onPress: () => {
              setScanned(false);
              setScanning(true);
            },
          },
          { text: 'Cancel', onPress: () => setScanning(false) },
        ]
      );
    }
  };

  const handleManualPairing = async () => {
    if (!pairingCode.trim()) {
      Alert.alert('Error', 'Please enter a pairing code.');
      return;
    }
    await verifyAndPair(pairingCode.trim());
  };

  const verifyAndPair = async (code) => {
    setLoading(true);
    try {
      const response = await api.verifyPairingCode(code);

      if (response.success) {
        setSessionId(response.sessionId);
        setShowBiometric(true);
      } else {
        Alert.alert(
          'Invalid Code',
          response.message || 'The pairing code is invalid or expired.',
          [
            {
              text: 'Try Again',
              onPress: () => {
                setPairingCode('');
                setScanned(false);
              },
            },
          ]
        );
      }
    } catch (error) {
      console.error('Error verifying pairing code:', error);
      Alert.alert(
        'Error',
        error.response?.data?.message ||
          'Failed to verify pairing code. Please check your internet connection and try again.',
        [
          {
            text: 'Retry',
            onPress: () => {
              setPairingCode('');
              setScanned(false);
            },
          },
        ]
      );
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricSuccess = async (biometricData) => {
    setLoading(true);
    try {
      const deviceName = Device.deviceName || 'My Device';

      const response = await api.completePairing(sessionId, deviceName, biometricData);

      if (response.success) {
        Alert.alert(
          'Pairing Successful',
          'Your device has been paired successfully with BioVault!',
          [
            {
              text: 'Continue',
              onPress: () => {
                if (route.params?.onPairingComplete) {
                  route.params.onPairingComplete();
                }
              },
            },
          ]
        );
      } else {
        Alert.alert(
          'Pairing Failed',
          response.message || 'Failed to complete pairing. Please try again.'
        );
        setShowBiometric(false);
      }
    } catch (error) {
      console.error('Error completing pairing:', error);
      Alert.alert(
        'Error',
        error.response?.data?.message ||
          'Failed to complete pairing. Please try again.',
        [
          {
            text: 'OK',
            onPress: () => setShowBiometric(false),
          },
        ]
      );
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricCancel = () => {
    setShowBiometric(false);
    setPairingCode('');
    setSessionId(null);
    setScanned(false);
  };

  if (showBiometric) {
    return (
      <BiometricPrompt
        promptMessage="Authenticate to pair device"
        onSuccess={handleBiometricSuccess}
        onCancel={handleBiometricCancel}
      />
    );
  }

  if (scanning) {
    return (
      <View style={styles.scannerContainer}>
        <BarCodeScanner
          onBarCodeScanned={scanned ? undefined : handleBarCodeScanned}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.scannerOverlay}>
          <View style={styles.scannerFrame} />
          <Text style={styles.scannerText}>Scan the QR code from BioVault</Text>
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={() => setScanning(false)}
          >
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <Animated.View style={[styles.content, { opacity: fadeAnim }]}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerIcon}>🔐</Text>
          <Text style={styles.title}>Pair Your Device</Text>
          <Text style={styles.subtitle}>
            Connect your mobile device to BioVault for secure biometric authentication
          </Text>
        </View>

        {/* Instructions */}
        <View style={styles.instructionsCard}>
          <Text style={styles.instructionsTitle}>How to Pair:</Text>
          <View style={styles.instructionStep}>
            <Text style={styles.stepNumber}>1</Text>
            <Text style={styles.stepText}>
              Open BioVault on your computer and go to Settings
            </Text>
          </View>
          <View style={styles.instructionStep}>
            <Text style={styles.stepNumber}>2</Text>
            <Text style={styles.stepText}>
              Click "Add Mobile Device" to generate a QR code
            </Text>
          </View>
          <View style={styles.instructionStep}>
            <Text style={styles.stepNumber}>3</Text>
            <Text style={styles.stepText}>
              Scan the QR code or enter the pairing code manually
            </Text>
          </View>
        </View>

        {/* QR Scanner Button */}
        <TouchableOpacity
          style={styles.scanButton}
          onPress={handleStartScanning}
          activeOpacity={0.8}
          disabled={loading}
        >
          <Text style={styles.scanButtonIcon}>📷</Text>
          <Text style={styles.scanButtonText}>Scan QR Code</Text>
        </TouchableOpacity>

        {/* Divider */}
        <View style={styles.divider}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>OR</Text>
          <View style={styles.dividerLine} />
        </View>

        {/* Manual Entry */}
        <View style={styles.manualEntry}>
          <Text style={styles.manualLabel}>Enter Pairing Code Manually</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter 6-digit code"
            placeholderTextColor="#9ca3af"
            value={pairingCode}
            onChangeText={setPairingCode}
            maxLength={6}
            keyboardType="number-pad"
            autoCapitalize="characters"
            editable={!loading}
          />
          <TouchableOpacity
            style={[styles.pairButton, loading && styles.pairButtonDisabled]}
            onPress={handleManualPairing}
            activeOpacity={0.8}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Text style={styles.pairButtonText}>Pair Device</Text>
                <Text style={styles.pairButtonIcon}>→</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* Security Note */}
        <View style={styles.securityNote}>
          <Text style={styles.securityIcon}>🔒</Text>
          <Text style={styles.securityText}>
            Your device will be securely paired using end-to-end encryption. Your
            biometric data never leaves your device.
          </Text>
        </View>
      </Animated.View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f9fafb',
  },
  content: {
    flex: 1,
    padding: 24,
  },
  header: {
    alignItems: 'center',
    marginBottom: 32,
    marginTop: 20,
  },
  headerIcon: {
    fontSize: 64,
    marginBottom: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1f2937',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 16,
    color: '#6b7280',
    textAlign: 'center',
    lineHeight: 24,
    paddingHorizontal: 16,
  },
  instructionsCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  instructionsTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1f2937',
    marginBottom: 16,
  },
  instructionStep: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#7c3aed',
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 28,
    marginRight: 12,
  },
  stepText: {
    flex: 1,
    fontSize: 14,
    color: '#4b5563',
    lineHeight: 20,
    paddingTop: 4,
  },
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#7c3aed',
    paddingVertical: 18,
    borderRadius: 16,
    shadowColor: '#7c3aed',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  scanButtonIcon: {
    fontSize: 24,
    marginRight: 12,
  },
  scanButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 24,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#d1d5db',
  },
  dividerText: {
    marginHorizontal: 16,
    fontSize: 14,
    color: '#6b7280',
    fontWeight: '500',
  },
  manualEntry: {
    marginBottom: 24,
  },
  manualLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1f2937',
    marginBottom: 12,
  },
  input: {
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 16,
    fontSize: 18,
    color: '#1f2937',
    textAlign: 'center',
    letterSpacing: 4,
    marginBottom: 12,
  },
  pairButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#7c3aed',
    paddingVertical: 16,
    borderRadius: 12,
  },
  pairButtonDisabled: {
    backgroundColor: '#a78bfa',
    opacity: 0.7,
  },
  pairButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginRight: 8,
  },
  pairButtonIcon: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#f3e8ff',
    padding: 16,
    borderRadius: 12,
  },
  securityIcon: {
    fontSize: 20,
    marginRight: 12,
  },
  securityText: {
    flex: 1,
    fontSize: 13,
    color: '#6b7280',
    lineHeight: 20,
  },
  scannerContainer: {
    flex: 1,
  },
  scannerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scannerFrame: {
    width: 250,
    height: 250,
    borderWidth: 3,
    borderColor: '#fff',
    borderRadius: 16,
    backgroundColor: 'transparent',
  },
  scannerText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    marginTop: 32,
    textAlign: 'center',
    paddingHorizontal: 32,
  },
  cancelButton: {
    marginTop: 32,
    paddingVertical: 12,
    paddingHorizontal: 32,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 24,
  },
  cancelButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});

export default PairingScreen;
