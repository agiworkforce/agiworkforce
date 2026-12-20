import { describe, expect, it } from 'vitest';
import {
  PICKER_ROUTING_CHOICE_OPTIONS,
  ROUTING_PROFILE_CHOICE_OPTIONS,
  autoAliasForRoutingProfile,
  conversationModelForRoutingChoice,
  getAutoRoutingProfileTiers,
  getDefaultAutoRoutingProfile,
  routingProfileChoiceForAlias,
} from '../index';

const aliasOf = (profile: 'economy' | 'balanced' | 'premium') =>
  getAutoRoutingProfileTiers().find((tier) => tier.profile === profile)!.id;

describe('the routing choices a person can make beside Auto', () => {
  it('names the quickest-model choice Fast and routes it on the economy profile', () => {
    const fast = ROUTING_PROFILE_CHOICE_OPTIONS.find((option) => option.choice === 'speed');

    expect(fast?.label).toBe('Fast');
    expect(autoAliasForRoutingProfile('speed')).toBe(aliasOf('economy'));
  });

  it('keeps Best on the premium profile and Economy on the economy profile', () => {
    expect(autoAliasForRoutingProfile('quality')).toBe(aliasOf('premium'));
    expect(autoAliasForRoutingProfile('cost')).toBe(aliasOf('economy'));
    expect(autoAliasForRoutingProfile('auto')).toBeNull();
  });

  it('reads a stored tier alias back as the choice that produced it', () => {
    expect(routingProfileChoiceForAlias(aliasOf('premium'))).toBe('quality');
    expect(routingProfileChoiceForAlias(aliasOf('economy'))).toBe('speed');
    expect(routingProfileChoiceForAlias(aliasOf('balanced'))).toBe('auto');
    expect(routingProfileChoiceForAlias(getDefaultAutoRoutingProfile().id)).toBeNull();
    expect(routingProfileChoiceForAlias('not-an-alias')).toBeNull();
    expect(routingProfileChoiceForAlias(null)).toBeNull();
  });

  it('offers a picker only Auto and Fast, while Best and Economy stay valid choices', () => {
    expect(PICKER_ROUTING_CHOICE_OPTIONS.map((option) => option.choice)).toEqual(['auto', 'speed']);
    expect(ROUTING_PROFILE_CHOICE_OPTIONS.map((option) => option.choice)).toEqual([
      'auto',
      'speed',
      'quality',
      'cost',
    ]);
  });

  it('saves each choice as the chat model that reads back as the same choice', () => {
    const roundTrip = (choice: 'auto' | 'speed' | 'quality') =>
      routingProfileChoiceForAlias(conversationModelForRoutingChoice(choice));

    expect(conversationModelForRoutingChoice('auto')).toBe(getDefaultAutoRoutingProfile().id);
    expect(conversationModelForRoutingChoice('speed')).toBe(aliasOf('economy'));
    expect(conversationModelForRoutingChoice('quality')).toBe(aliasOf('premium'));
    expect(roundTrip('speed')).toBe('speed');
    expect(roundTrip('quality')).toBe('quality');
    expect(roundTrip('auto')).toBeNull();
  });
});
