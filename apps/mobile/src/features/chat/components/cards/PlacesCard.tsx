import { useCallback, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { ExternalLink, MapPinned, Star } from 'lucide-react-native';
import {
  GOOGLE_MAPS_ATTRIBUTION,
  type PlacesCardBody,
  type PlacesCardPlace,
} from '@agiworkforce/types';
import { Image } from 'expo-image';
import {
  PLACE_PHOTO_THUMBNAIL_WIDTH_PX,
  googleMapsPlaceUrl,
  placePhotoUrl,
} from '@agiworkforce/cloud-contracts';
import {
  assistantNoteForPlace,
  openNowLabel,
  placeMarkerName,
  placeSummaryLine,
  ratingLabel,
  reviewCountLabel,
} from '@agiworkforce/unified-chat/place-facts';
import { openUntrustedUrlInAppBrowser } from '@/lib/safeOpenURL';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { openProviderTerms, PlaceDetailSheet, type PlacePhotoAccess } from './PlaceDetailSheet';
import { placesScope } from './placeFacts';
import type { TileAccess } from '../../services/mapTiles';

export const PLACES_EMPTY_MESSAGE = 'No places matched this search.';
export const PLACES_STORED_MESSAGE =
  'Place details are not saved with the chat. Ask again to see them.';

const THUMBNAIL_SIZE = 48;
const TARGET = 44;

function PlaceThumbnail({
  place,
  photoAccess,
}: {
  place: PlacesCardPlace;
  photoAccess: PlacePhotoAccess | null;
}) {
  const { colors } = useTheme();
  const photo = place.photos?.[0];
  const [failedReference, setFailedReference] = useState<string | null>(null);
  return (
    <View
      style={{
        width: THUMBNAIL_SIZE,
        height: THUMBNAIL_SIZE,
        borderRadius: 8,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceHover,
      }}
    >
      {photo && photoAccess && failedReference !== photo.reference ? (
        <Image
          testID="places-list-photo"
          accessible={false}
          source={{
            uri: `${photoAccess.base}${placePhotoUrl(photo.reference, PLACE_PHOTO_THUMBNAIL_WIDTH_PX)}`,
            headers: photoAccess.headers,
          }}
          contentFit="cover"
          onError={() => setFailedReference(photo.reference)}
          style={{ width: THUMBNAIL_SIZE, height: THUMBNAIL_SIZE }}
        />
      ) : (
        <View testID="places-photo-placeholder">
          <MapPinned size={20} color={colors.textSecondary} />
        </View>
      )}
    </View>
  );
}

/** A place kept only as its ID: the row opens it in Google Maps, since nothing else of it is saved. */
function StoredPlaceRow({
  place,
  index,
  scope,
}: {
  place: PlacesCardPlace;
  index: number;
  scope: string;
}) {
  const { colors } = useTheme();
  const url = googleMapsPlaceUrl(place.placeId, scope);
  return (
    <PressableBox
      testID="places-stored-row"
      accessibilityRole="link"
      accessibilityLabel={`Place ${index + 1}, open in Google Maps`}
      onPress={() => {
        void openUntrustedUrlInAppBrowser(url).then((opened) => {
          if (!opened) void Linking.openURL(url).catch(() => undefined);
        });
      }}
      style={{
        minHeight: TARGET,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: 8,
        borderRadius: 12,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surfaceElevated,
      }}
    >
      <Text
        variant="inline"
        style={{ fontSize: typeScale.subhead, fontWeight: '600', color: colors.textPrimary }}
      >
        {`Place ${index + 1}`}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Text variant="inline" style={{ fontSize: typeScale.caption, color: colors.textSecondary }}>
          Open in Google Maps
        </Text>
        <ExternalLink size={12} color={colors.textSecondary} />
      </View>
    </PressableBox>
  );
}

function PlaceRow({
  place,
  selected,
  photoAccess,
  onPress,
}: {
  place: PlacesCardPlace;
  selected: boolean;
  photoAccess: PlacePhotoAccess | null;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const rating = ratingLabel(place.rating);
  const reviews = reviewCountLabel(place.reviewCount);
  const open = openNowLabel(place.openNow);
  const summary = placeSummaryLine(place);
  return (
    <PressableBox
      testID="places-list-row"
      accessibilityRole="button"
      accessibilityLabel={placeMarkerName(place)}
      accessibilityHint="Shows details for this place"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        minHeight: TARGET,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 8,
        borderRadius: 12,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: selected ? colors.teal : colors.border,
        backgroundColor: colors.surfaceElevated,
      }}
    >
      <PlaceThumbnail place={place} photoAccess={photoAccess} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text
          variant="inline"
          numberOfLines={1}
          style={{ fontSize: typeScale.subhead, fontWeight: '600', color: colors.textPrimary }}
        >
          {place.name}
        </Text>
        {rating || summary ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {rating ? (
              <>
                <Star size={12} color={colors.agentWarning} fill={colors.agentWarning} />
                <Text
                  variant="inline"
                  style={{
                    fontSize: typeScale.caption,
                    fontWeight: '600',
                    color: colors.textPrimary,
                  }}
                >
                  {rating}
                </Text>
                {reviews ? (
                  <Text
                    variant="inline"
                    style={{ fontSize: typeScale.caption, color: colors.textSecondary }}
                  >
                    {reviews}
                  </Text>
                ) : null}
              </>
            ) : null}
            {summary ? (
              <Text
                variant="inline"
                numberOfLines={1}
                style={{ flexShrink: 1, fontSize: typeScale.caption, color: colors.textSecondary }}
              >
                {summary}
              </Text>
            ) : null}
          </View>
        ) : null}
        {open ? (
          <Text
            variant="inline"
            style={{
              fontSize: typeScale.caption,
              fontWeight: '600',
              color: place.openNow ? colors.agentSuccess : colors.textSecondary,
            }}
          >
            {open}
          </Text>
        ) : null}
      </View>
    </PressableBox>
  );
}

/**
 * Places from Google Maps are listed, never drawn on a map of ours: Google's terms allow its
 * place content beside its own map or with none. The tile server and its access stay as props
 * only because place photos are served through the same authorised base.
 */
export function PlacesCard({
  body,
  tileBaseUrl,
  tileAccess,
  assistantText,
}: {
  body: PlacesCardBody;
  tileBaseUrl: string;
  tileAccess: TileAccess;
  assistantText?: string;
}) {
  const { colors } = useTheme();
  const photoAccess = useMemo<PlacePhotoAccess | null>(
    () =>
      tileAccess.status === 'ready'
        ? { base: tileBaseUrl.replace(/\/$/, ''), headers: tileAccess.headers }
        : null,
    [tileAccess, tileBaseUrl],
  );
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const places = body.places;
  const scope = placesScope(body);
  const stored = places.length > 0 && places.every((place) => !place.name);
  const selectedPlace = selectedIndex === null ? null : (places[selectedIndex] ?? null);

  const step = useCallback(
    (delta: number) => {
      setSelectedIndex((current) =>
        current === null || places.length === 0
          ? current
          : (current + delta + places.length) % places.length,
      );
    },
    [places.length],
  );

  return (
    <View
      testID="interactive-card-places"
      accessibilityLabel={`Places for ${scope}`}
      style={{
        marginTop: 12,
        borderRadius: 16,
        borderCurve: 'continuous',
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surfaceElevated,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          columnGap: 12,
          rowGap: 2,
          paddingHorizontal: 12,
          paddingTop: 12,
          paddingBottom: 8,
        }}
      >
        <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MapPinned size={16} color={colors.teal} />
          <Text
            variant="inline"
            selectable
            accessibilityRole="header"
            numberOfLines={1}
            style={{
              flexShrink: 1,
              fontSize: typeScale.body,
              fontWeight: '600',
              color: colors.textPrimary,
            }}
          >
            {scope}
          </Text>
        </View>
        {body.localTime && !stored ? (
          <Text variant="inline" style={{ fontSize: typeScale.caption, color: colors.textMuted }}>
            {`${body.openNowRequested ? 'Open at' : 'Checked'} ${body.localTime}`}
          </Text>
        ) : null}
      </View>

      {places.length === 0 ? (
        <Text
          variant="inline"
          testID="places-card-empty"
          selectable
          style={{
            paddingHorizontal: 12,
            fontSize: typeScale.subhead,
            color: colors.textSecondary,
          }}
        >
          {PLACES_EMPTY_MESSAGE}
        </Text>
      ) : (
        <View testID="places-card-list" style={{ gap: 8, paddingHorizontal: 12, paddingTop: 4 }}>
          {places.map((place, index) =>
            place.name ? (
              <PlaceRow
                key={place.placeId}
                place={place}
                selected={selectedIndex === index}
                photoAccess={photoAccess}
                onPress={() => setSelectedIndex(index)}
              />
            ) : (
              <StoredPlaceRow key={place.placeId} place={place} index={index} scope={scope} />
            ),
          )}
        </View>
      )}

      {stored ? (
        <Text
          variant="inline"
          testID="places-card-stored"
          style={{
            paddingHorizontal: 12,
            paddingTop: 8,
            fontSize: typeScale.caption,
            color: colors.textSecondary,
          }}
        >
          {PLACES_STORED_MESSAGE}
        </Text>
      ) : null}

      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          paddingHorizontal: 12,
          paddingTop: 4,
          paddingBottom: body.termsUrl ? 0 : 12,
        }}
      >
        <Text
          variant="inline"
          testID="places-card-attribution"
          selectable
          style={{ fontSize: typeScale.caption, color: colors.textMuted }}
        >
          {GOOGLE_MAPS_ATTRIBUTION}
        </Text>
        {body.termsUrl ? (
          <>
            <Text variant="inline" style={{ fontSize: typeScale.caption, color: colors.textMuted }}>
              {' '}
              ·{' '}
            </Text>
            <PressableBox
              accessibilityRole="link"
              accessibilityLabel="Terms"
              onPress={() => openProviderTerms(body.termsUrl!)}
              style={{ minHeight: TARGET, justifyContent: 'center' }}
            >
              <Text
                variant="inline"
                style={{
                  fontSize: typeScale.caption,
                  color: colors.textMuted,
                  textDecorationLine: 'underline',
                }}
              >
                Terms
              </Text>
            </PressableBox>
          </>
        ) : null}
      </View>

      <PlaceDetailSheet
        place={selectedPlace}
        index={selectedIndex ?? 0}
        total={places.length}
        note={selectedPlace?.name ? assistantNoteForPlace(assistantText, selectedPlace.name) : null}
        photoAccess={photoAccess}
        scope={scope}
        attribution={GOOGLE_MAPS_ATTRIBUTION}
        termsUrl={body.termsUrl}
        onClose={() => setSelectedIndex(null)}
        onStep={step}
      />
    </View>
  );
}
