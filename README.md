# LEAP-DESIGN v3.2

LEAP-DESIGN v3.2 is an Angular-based frontend framework designed for the **LEAP App Builder**, a powerful no-code tool that enables users to create applications with minimal effort. This project provides a user-friendly and highly customizable interface to streamline the app development process.

## Code organization

Designer-specific components, dialogs and services are under `src/app/design`; runtime-specific
code is under `src/app/run`. Cross-area and application-wide dependencies remain in `src/app/_shared`.
When synchronizing runtime components with LEAP-RUN, include their runtime-local dependencies and
preserve LEAP-RUN's own start component and routing.

# Features

<img width="840" height="434" alt="image" src="https://github.com/user-attachments/assets/c5aff9dc-c0d8-4c75-9402-6976d23c3106" />

## 🎨 Designer Tools

### **Custom Form Builder**
- Supports a wide variety of input types with flexible configurations (validation, Cogna AI integration).
- Includes top-level containers (Tabs, Accordions), child sections, and customizable form facets.
- Form lifecycle management (on init, on save, on submit, on view).
- Conditional field logic (pre-requisite and post-action support).
- Macro-like "evaluated fields" for dynamic field values.

### **Custom Process Flow**
- Dynamic tier support (e.g., HOD, immediate supervisor).
- Unlimited approval tiers.
- Custom approval form designer.

### **Dataset Builder**
- Intuitive dataset design interface.
- Custom filters and dataset actions.
- Auto-generated RESTful endpoints.
- Built-in features like grouping, sorting, and pagination.

### **Dashboard Builder**
- Easy-to-use chart creation for various chart types.
- Basic data aggregation support.
- Auto-creation of RESTful endpoints for statistics.

### **Custom Screen Builder**
- Prebuilt screen types (QR Scanner, Prompt, Entry Page/List, Static Page, Calendar, Chatbot, Bucket, Map, Mailbox, Combined View).
- Integrated code editor with form/dataset binding.
- Event handling via `$go`, `$popup`, and built-in functions.

### **App Structure Editor**
- Drag-and-drop navigation and layout editor.
- Easy-to-manage access control settings.

### **Lookup Manager**
- Import/export lookup data using Excel files.
- Integration with 3rd-party RESTful endpoints.

### **Mailer Manager**
- Centralized mail template management for workflow and notification actions.
- Notification history tracking.
- Mail scheduling capabilities.

### **Endpoint Manager**
- Manage inbound endpoints for integration with external RESTful APIs.
- Built-in support for OAuth2-secured endpoints.

### **Role Manager**
- Role-based access control (RBAC) for application users.
- Roles are reusable across forms, processes, and screens.

### Privacy settings
- App Properties includes opt-in privacy settings for selected standard forms, with Bahasa Malaysia
  and English notices, a privacy contact, optional consent purposes, and inventory and retention notes.
- Selected forms show a compact link to the full notice and optional consent choices. A reminder is
  shown until the dialog is opened; it does not prevent saving and all choices are unchecked by default.
- On the first save of a new standard-form entry, consent choices and the notice version are recorded
  in the entry's `$privacyConsent` data. A changed notice or purpose receives a new version.
- Consent is optional and does not itself prevent downstream processing. Withdrawal, access,
  correction, retention, deletion, incident response, and applicable GDPR rights require the app
  owner to operate documented procedures. Deleting an entry may leave soft-deleted data, trails,
  files, backups, or other copies.
- These controls do not cover custom screens, APIs, imports, Lambda, automated form scripts, or
  third-party integrations. They do not provide tamper-proof consent records or certify compliance.
  App settings, including inventory and retention notes, may be visible to app users; do not put
  sensitive internal information there. Review access controls and collection paths before use.
- Deploy the matching LEAP-IO changes before enabling consent purposes. Existing apps remain
  unchanged until privacy settings are enabled.


## 🗂️ LEAP Bucket
- Simplified file upload management for your app.
- Built-in usage insights (file type, size, upload field tracking).
- Export all files as a ZIP archive.
- Integrated antivirus scanning with logging.
- Accessible via custom screens or RESTful endpoints.


## 🧠 LEAP Cogna (AI Integration)
- Built-in tools for seamless AI/LLM integration.
- Supports cloud AI providers: OpenAI, Hugging Face, DeepSeek.
- Local inference support: Ollama, LocalAI.
- ONNX model support (e.g., YOLO, ResNet, MobileNet).
- Vector DB integration: Chroma DB, Milvus, or built-in storage.
- Custom RAG builder for document Q&A and knowledge integration.
- AI agent builder with tool-based interactions.
- Customize and fine-tune inference parameters.
- Leverage your own bucket files and datasets for RAG pipelines.
- Integration with 3rd-party MCP servers.

Creator profile AI assistant settings can suggest models from the configured OpenAI-compatible
provider after an API key is supplied. When editing an assistant, its saved key is used only
with its saved base URL. If model discovery is unavailable, enter the model name manually.
Discovery sends the key to the configured URL from the backend; deployments should restrict
creator access and backend outbound network access appropriately.

The AI assistant can propose a new Krypta contract using Solidity 0.8.19. Applying the
reviewed plan saves the source only; review and compile it in Krypta, and audit it before
deployment. Deployments with a custom assistant action schema must include
`create_krypta_contract` with `name` and `source` payload fields.

Both the creator assistant and the runtime user assistant accept PDF, Word (`.doc`, `.docx`),
Excel (`.xlsx`), PowerPoint (`.pptx`), PNG, JPEG, GIF, and WebP attachments (4 MB each, 8 MB
total per request). PDF and Office files are converted to text by the backend, so they must
contain selectable text; images require a vision-capable model.


## ⚙️ LEAP Lambda (Function-as-a-Service)
- Lightweight serverless environment for building custom logic.
- Language support: JavaScript, Groovy/Java, Python.
- Bind directly to form entries, datasets, or lookups.
- Rich set of built-in utility functions.
- Expose as RESTful service for integration.

### Lambda libraries

Mark a JavaScript lambda **Make available as a library** and export its functions,
using your own function name:

```js
function myFunction(id) {
  return _entry.byId(id, _this);
}
exports.myFunction = myFunction;
```

In another lambda in the same app, add the library and its required bindings (such as
`Entry`), then call `lambda_1123.myFunction(2590)` using the library's ID. A platform
manager may also enable **Make library available platform-wide** so creators in other apps
can bind it. A published platform library may require common service bindings, but not
app-specific datasets, dashboards, lookups, or other libraries. Consumers must still add
every required service binding.

Publishing makes the library and its source available to creators across the platform;
do not include secrets in its code. Only managers who are authorized creators can edit,
unpublish, or delete a published library. Libraries
initialize on each invocation, share the caller's runtime and identity, and use the caller's
`_this` and bindings. They are not a security sandbox and should be trusted like the caller's
own code. Library-to-library bindings are not supported. Updates affect consumers immediately;
there is no version pinning. Once existing cache entries are cleared, output is not cached for
consumers with library bindings.
Deleting or unmarking a library, or changing its required bindings, can break its consumers.
When an app is imported, library binding variables retain their original names so scripts and
string values do not change; the binding points to the imported library. Imported library copies
are not published platform-wide. Cloning keeps references to external platform libraries.
Importing an app with such bindings is not supported; remove them before export and re-add
them after import.
The editor suggests saved, top-level exports written as `exports.name = ...` or
`exports['name'] = ...` after typing the library variable and a dot. Dynamically assigned
exports are not discovered; reopen or reload the consumer after saving library changes.
The output cache is local to each backend instance: after adding or removing a library binding,
clear the consumer's output cache on every instance before relying on cached output again.
Deploy the matching LEAP-IO changes before using libraries.


## 🔧 App Management
- Application summary dashboard with usage insights.
- Create and restore from app restore points (snapshots).
- API key support for non-OAuth2/OIDC integrations.

---

# About LEAP App Builder

**LEAP App Builder** is a web-based application development platform designed to streamline the creation of modern web apps. It is powered by three core components:

- **LEAP-IO** – The backend engine that powers data processing and API services  
- **LEAP-DESIGN** – A no-code editor for designing app logic and UI  
- **LEAP-RUN** – The runtime engine that executes and renders the app in real time

LEAP App Builder adopts a **building block** and **metadata-driven** approach, allowing apps to be constructed from reusable components. By leveraging a technology-agnostic metadata format, applications built with LEAP remain compatible and up-to-date with the evolving LEAP runtime — without requiring manual intervention from developers.

## Available Instances
<img width="300" alt="LEAP-based Platform" src="https://github.com/user-attachments/assets/5a022a7a-e474-44dc-b04c-4a809a008bde" />

As of now, there are **six active instances** of the LEAP App Builder platform:

1. **LEAPMY** – Public and community instance  
2. **IA** – Privately managed by UNIMAS  
3. **AA** – Privately managed by UNIMAS  
4. **IREKA** – Commercial installation by UNIMAS  
5. **AppWizard** – Privately managed by Sarawak Skills  
6. **KBORNEO** – Privately managed by ICATS University College

## Prerequisites
Before running the project, ensure you have the following installed:

- [Node.js](https://nodejs.org/) (Latest LTS recommended)
- [Angular CLI](https://angular.io/cli)
- Package Manager: `npm` or `yarn`

## Installation

1. Clone the repository:
   ```sh
   git clone https://github.com/your-repo/LEAP-DESIGN.git
   cd LEAP-DESIGN
   ```
2. Install dependencies:
   ```sh
   npm install
   ```

## Running the Project

To start the development server, run:
```sh
ng serve
```

Then, open [http://localhost:4200](http://localhost:4200) in your browser.

## Building for Production

To generate an optimized production build, use:
```sh
ng build
```

## Contribution
We welcome contributions! To get started:
1. Fork the repository.
2. Create a feature branch: `git checkout -b feature-name`
3. Commit your changes: `git commit -m 'Add feature'`
4. Push to the branch: `git push origin feature-name`
5. Open a pull request.

## License
This project is licensed under the [MIT License](LICENSE).

## Contact
For inquiries or support, reach out via [benzourry@gmail.com](mailto:benzourry@gmail.com) or open an issue in the repository.

---

Happy building with **LEAP App Builder**! 🚀

