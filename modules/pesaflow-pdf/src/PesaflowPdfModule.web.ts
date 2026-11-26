import { NativeModule, registerWebModule } from "expo";

// PesaflowPdfModule is not available on the web platform.
class PesaflowPdfModule extends NativeModule<{}> {}

export default registerWebModule(PesaflowPdfModule, "PesaflowPdfModule");
