import { describe, expect, it, jest } from '@jest/globals';
import { screen, userEvent } from '@testing-library/react-native';

import type { PhotoDraft } from '@/features/listings/save';
import { renderWithQueries } from '@/test/render';

import { emptyListingForm, ListingForm, type ListingFormSubmit } from '../listing-form';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const photo: PhotoDraft = {
  key: 'p1',
  kind: 'new',
  uri: 'file:///lamp.jpg',
  width: 800,
  height: 600,
};

function setup(photos: PhotoDraft[] = []) {
  const onSubmit = jest.fn<(submit: ListingFormSubmit) => Promise<void>>(async () => undefined);
  const view = renderWithQueries(
    <ListingForm
      mode="create"
      initial={emptyListingForm()}
      initialPhotos={photos}
      shop={null}
      progress={null}
      onSubmit={onSubmit}
    />,
  );
  return { onSubmit, view };
}

describe('ListingForm', () => {
  it('explains every missing field', async () => {
    const user = userEvent.setup();
    const { onSubmit, view } = setup();
    await view;
    await user.press(screen.getByTestId('post-listing'));
    expect(await screen.findByText('Give it a title of at least 3 characters.')).toBeOnTheScreen();
    expect(screen.getByText('Pick a category.')).toBeOnTheScreen();
    expect(screen.getByText('Enter a price, or 0 if it’s free.')).toBeOnTheScreen();
    expect(screen.getByText('Pick a condition.')).toBeOnTheScreen();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('needs a photo to post an item, but not to save a draft', async () => {
    const user = userEvent.setup();
    const { onSubmit, view } = setup();
    await view;
    await user.type(screen.getByTestId('title-input'), 'Desk lamp');
    await user.press(screen.getByTestId('form-category-furniture'));
    await user.type(screen.getByTestId('price-input'), '12.50');
    await user.press(screen.getByTestId('condition-good'));

    await user.press(screen.getByTestId('post-listing'));
    expect(
      await screen.findByText('Add at least one photo before posting an item.'),
    ).toBeOnTheScreen();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.press(screen.getByTestId('save-draft'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      publish: false,
      photos: [],
      values: {
        kind: 'item',
        title: 'Desk lamp',
        categoryId: 'cat-furniture',
        price: 1250,
        condition: 'good',
      },
    });
  });

  it('posts an item with its photos', async () => {
    const user = userEvent.setup();
    const { onSubmit, view } = setup([photo]);
    await view;
    await user.type(screen.getByTestId('title-input'), 'Desk lamp');
    await user.press(screen.getByTestId('form-category-furniture'));
    await user.type(screen.getByTestId('price-input'), '0');
    await user.press(screen.getByTestId('condition-fair'));
    await user.press(screen.getByTestId('post-listing'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      publish: true,
      photos: [photo],
      values: { price: 0, condition: 'fair' },
    });
  });

  it('switches to service fields and posts without photos', async () => {
    const user = userEvent.setup();
    const { onSubmit, view } = setup();
    await view;
    await user.press(screen.getByRole('tab', { name: 'A service' }));
    expect(screen.queryByTestId('condition-good')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('form-category-furniture')).not.toBeOnTheScreen();

    await user.type(screen.getByTestId('title-input'), 'Calculus tutoring');
    await user.press(screen.getByTestId('form-category-tutoring'));
    await user.type(screen.getByTestId('price-input'), '25');
    await user.press(screen.getByRole('tab', { name: 'Per hour' }));
    await user.type(screen.getByTestId('duration-input'), '5');
    await user.press(screen.getByTestId('post-listing'));
    expect(
      await screen.findByText('Enter 15 to 600 minutes, or leave it empty.'),
    ).toBeOnTheScreen();

    await user.type(screen.getByTestId('duration-input'), '0');
    await user.press(screen.getByTestId('post-listing'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      publish: true,
      values: {
        kind: 'service',
        categoryId: 'cat-tutoring',
        price: 2500,
        priceUnit: 'hour',
        durationMinutes: 50,
      },
    });
  });
});
