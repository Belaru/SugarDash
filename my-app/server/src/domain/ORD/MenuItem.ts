import { MenuItemStatus } from './MenuItemStatus.js';

export class MenuItem {
  public readonly itemId: number;
  public itemName: string;
  public price: number;
  public status: MenuItemStatus;
  public imageUrl: string | null;

  constructor(
    itemId: number,
    itemName: string,
    price: number,
    status: MenuItemStatus,
    imageUrl: string | null = null
  ) {
    this.itemId = itemId;
    this.itemName = itemName;
    this.price = price;
    this.status = status;
    this.imageUrl = imageUrl;
  }
}
