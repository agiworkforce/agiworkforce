import { buildMetadata } from '@/lib/seo/metadata';
import { MANAGED_MEDIA_MAX_IMAGE_REFERENCES } from '@agiworkforce/cloud-contracts';
import {
  billingPlanCapabilityPlanLabels,
  interactionMode,
  PRODUCT_NAMES,
} from '@agiworkforce/types';
import { IMAGE_STYLE_PRESETS } from '@/features/chat/lib/imageGenerationOptions';
import { SitePage } from '@/features/site/components/SitePage';
import { Images } from '@/features/site/features/Images';
import { SURFACE_STATUS } from '@/lib/marketing-constants';

const IMAGE_PLANS = billingPlanCapabilityPlanLabels('image_generation');
const CREATE_IMAGE = interactionMode('image').label;
const STYLE_SAMPLE = IMAGE_STYLE_PRESETS.slice(0, 3)
  .map((preset) => preset.label)
  .join(', ');

export const metadata = buildMetadata({
  title: 'AI image generation in chat',
  description:
    'Create an image from a description, pick its shape and style, then revise it by asking. See how it works, which plans include it and where images are kept.',
  path: '/features/images',
});

const IDS = {
  hero: 'agi-features-images-title',
  create: 'agi-features-images-create-title',
  bounds: 'agi-features-images-bounds-title',
  revise: 'agi-features-images-revise-title',
  close: 'agi-features-images-close-title',
} as const;

export default function ImageGenerationPage() {
  return (
    <SitePage>
      <Images
        ids={IDS}
        crumbs={[{ label: 'Features', href: '/features' }, { label: 'Image generation' }]}
        title="Create and edit images in a chat"
        lead="Describe a picture, choose its shape and style, then ask for changes in plain words. Every image you make is kept in your Library."
        slate={`${PRODUCT_NAMES.chat} on the web. ${SURFACE_STATUS.web}. The pictures on this page are drawn examples.`}
        actions={[
          { href: '/login?redirectTo=%2Fchat', label: 'Open chat' },
          { href: '/pricing#pricing-compare-title', label: 'See plans' },
        ]}
        picture="Drawn example: a paper boat on a calm lake"
        create={{
          title: 'Start from the composer, or ask in\u00a0a\u00a0chat.',
          body: 'Image generation runs in Cloud chats. Describe the picture and the result appears in the\u00a0conversation.',
          list: 'Ways to create an image',
          subject: 'A paper boat on a calm lake',
          styles: IMAGE_STYLE_PRESETS,
          stylesLabel: 'Style',
          field: 'Your image prompt',
          ways: [
            {
              label: 'Composer',
              body: `Open the composer menu and choose ${CREATE_IMAGE}. Close the Image pill to leave image\u00a0mode.`,
            },
            {
              label: 'Command',
              body: 'Type /image followed by a description to switch the composer to image\u00a0mode.',
            },
            {
              label: 'In a chat',
              body: 'On Web, when your plan includes image generation, AGI can call an image tool in an ordinary chat when you ask for a\u00a0picture.',
            },
            {
              label: 'Shape',
              body: 'Choose an aspect ratio from the ones the selected image model supports, or leave it on\u00a0Auto.',
            },
            {
              label: 'Style',
              body: `Style adds one of ${IMAGE_STYLE_PRESETS.length} preset phrases to your prompt, such as ${STYLE_SAMPLE}.`,
            },
            {
              label: 'Your image',
              body: 'Attach an image in image mode to edit it, make a variation or redraw a masked area, when the selected model supports\u00a0edits.',
            },
          ],
        }}
        bounds={{
          title: 'Each request is checked before an image is\u00a0made.',
          body: `Prompts pass moderation before a request reaches an image provider, and images you attach are checked before an edit runs. An edit can be guided by up to ${MANAGED_MEDIA_MAX_IMAGE_REFERENCES} more images. Generated images count toward your plan\u00a0usage.`,
        }}
        revise={{
          title: 'Change the result without starting\u00a0over.',
          body: 'On an image made in image mode, New version opens a revision panel. What it offers depends on whether the image model can edit an existing\u00a0image.',
          list: 'Ways to revise and keep an image',
          ways: [
            {
              id: 'describe',
              action: '“Add a few birds”',
              label: 'Describe',
              body: 'With an editing model, describing a change edits the image. Other models generate a new image and leave the original\u00a0unchanged.',
            },
            {
              id: 'area',
              action: 'Redraw the sun',
              label: 'Select area',
              body: 'With an editing model, paint over the part to change, or add a mask image, then describe the change. Only that part is\u00a0redrawn.',
            },
            {
              id: 'shape',
              action: 'Change the shape',
              label: 'Shape',
              body: 'Pick another aspect ratio to generate the image in a new shape. An editing model extends the picture to\u00a0fit.',
            },
            {
              id: 'variation',
              action: 'Make a variation',
              label: 'Variation',
              body: 'Variation asks an editing model for a new take on the\u00a0image.',
            },
            {
              id: 'versions',
              label: 'Versions',
              body: 'A revised image keeps its earlier versions on the card. Previous and Next move between\u00a0them.',
            },
            {
              id: 'keep',
              label: 'Keep',
              body: 'Copy or download the image, or copy a link that opens for people signed in to your workspace. Generated images are listed under Images in the Library; in a temporary chat, Save to Library keeps\u00a0one.',
            },
          ],
        }}
        close={{
          title: 'Choose a plan with image\u00a0generation.',
          body: `Image generation is included on ${IMAGE_PLANS} plans. On other plans the ${CREATE_IMAGE} row shows Upgrade. Availability also depends on account and workspace\u00a0access.`,
          action: { href: '/pricing#pricing-compare-title', label: 'See which plans include it' },
        }}
      />
    </SitePage>
  );
}
