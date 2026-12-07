import { Api } from "../shared/api";
import { createSocket } from "../shared/socket";

export const api = new Api("captain");
export const sock = createSocket(api);
