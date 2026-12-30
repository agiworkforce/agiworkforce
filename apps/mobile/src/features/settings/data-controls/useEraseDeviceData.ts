import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { wipeAllLocalData } from '@/services/dsarExport';
import { resetLocalInMemoryState } from './localDataSnapshot';

export function useEraseDeviceData(onErased: () => void) {
  const [isWiping, setIsWiping] = useState(false);

  const eraseDeviceData = useCallback(() => {
    Alert.alert(
      'Delete all local data?',
      "All chats, memory, settings and models on this device are deleted. This can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Everything',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Are you absolutely sure?',
              "All data on this device is deleted and you're signed out.",
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Yes, delete everything',
                  style: 'destructive',
                  onPress: async () => {
                    setIsWiping(true);
                    try {
                      await wipeAllLocalData({ afterPersistentWipe: resetLocalInMemoryState });
                      onErased();
                    } catch {
                      setIsWiping(false);
                      Alert.alert('Wipe failed', "Couldn't delete all local data. Try again.");
                    }
                  },
                },
              ],
            );
          },
        },
      ],
    );
  }, [onErased]);

  return { isWiping, eraseDeviceData };
}
