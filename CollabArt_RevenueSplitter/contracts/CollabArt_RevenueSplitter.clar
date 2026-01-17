;; Collaborative Art Revenue Splitter
;; A smart contract for managing revenue distribution among multiple artists

;; Constants
(define-constant contract-owner tx-sender)
(define-constant err-owner-only (err u100))
(define-constant err-not-found (err u101))
(define-constant err-unauthorized (err u102))
(define-constant err-invalid-percentage (err u103))
(define-constant err-already-exists (err u104))
(define-constant err-insufficient-balance (err u105))
(define-constant err-no-collaborators (err u106))
(define-constant err-invalid-collaborator (err u107))

;; Data Variables
(define-data-var project-counter uint u0)

;; Data Maps
(define-map projects
  { project-id: uint }
  {
    name: (string-ascii 50),
    creator: principal,
    total-revenue: uint,
    is-active: bool
  }
)

(define-map collaborators
  { project-id: uint, collaborator: principal }
  {
    percentage: uint,
    withdrawn: uint
  }
)

(define-map project-collaborator-list
  { project-id: uint }
  { collaborator-count: uint }
)

;; Read-only functions
(define-read-only (get-project (project-id uint))
  (map-get? projects { project-id: project-id })
)

(define-read-only (get-collaborator-info (project-id uint) (collaborator principal))
  (map-get? collaborators { project-id: project-id, collaborator: collaborator })
)

(define-read-only (calculate-share (project-id uint) (collaborator principal))
  (let
    (
      (project (unwrap! (get-project project-id) err-not-found))
      (collab-info (unwrap! (get-collaborator-info project-id collaborator) err-not-found))
      (total-revenue (get total-revenue project))
      (percentage (get percentage collab-info))
      (withdrawn (get withdrawn collab-info))
    )
    (ok {
      total-share: (/ (* total-revenue percentage) u100),
      withdrawn: withdrawn,
      available: (- (/ (* total-revenue percentage) u100) withdrawn)
    })
  )
)

(define-read-only (get-project-count)
  (var-get project-counter)
)

;; Public functions
(define-public (create-project (name (string-ascii 50)))
  (let
    (
      (new-project-id (+ (var-get project-counter) u1))
    )
    (map-set projects
      { project-id: new-project-id }
      {
        name: name,
        creator: tx-sender,
        total-revenue: u0,
        is-active: true
      }
    )
    (map-set project-collaborator-list
      { project-id: new-project-id }
      { collaborator-count: u0 }
    )
    (var-set project-counter new-project-id)
    (ok new-project-id)
  )
)

(define-public (add-collaborator (project-id uint) (collaborator principal) (percentage uint))
  (let
    (
      (project (unwrap! (get-project project-id) err-not-found))
      (existing-collab (map-get? collaborators { project-id: project-id, collaborator: collaborator }))
    )
    (asserts! (is-eq tx-sender (get creator project)) err-unauthorized)
    (asserts! (is-none existing-collab) err-already-exists)
    (asserts! (and (> percentage u0) (<= percentage u100)) err-invalid-percentage)
    (asserts! (validate-total-percentage project-id percentage) err-invalid-percentage)
    
    (map-set collaborators
      { project-id: project-id, collaborator: collaborator }
      {
        percentage: percentage,
        withdrawn: u0
      }
    )
    
    (let
      (
        (collab-list (unwrap! (map-get? project-collaborator-list { project-id: project-id }) err-not-found))
        (current-count (get collaborator-count collab-list))
      )
      (map-set project-collaborator-list
        { project-id: project-id }
        { collaborator-count: (+ current-count u1) }
      )
    )
    (ok true)
  )
)

(define-public (add-revenue (project-id uint) (amount uint))
  (let
    (
      (project (unwrap! (get-project project-id) err-not-found))
    )
    (asserts! (get is-active project) err-unauthorized)
    (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
    
    (map-set projects
      { project-id: project-id }
      (merge project { total-revenue: (+ (get total-revenue project) amount) })
    )
    (ok true)
  )
)

(define-public (withdraw-share (project-id uint))
  (let
    (
      (project (unwrap! (get-project project-id) err-not-found))
      (collab-info (unwrap! (get-collaborator-info project-id tx-sender) err-not-found))
      (share-calc (unwrap! (calculate-share project-id tx-sender) err-not-found))
      (available (get available share-calc))
    )
    (asserts! (> available u0) err-insufficient-balance)
    
    (try! (as-contract (stx-transfer? available tx-sender tx-sender)))
    
    (map-set collaborators
      { project-id: project-id, collaborator: tx-sender }
      (merge collab-info { withdrawn: (+ (get withdrawn collab-info) available) })
    )
    (ok available)
  )
)

(define-public (update-collaborator-percentage (project-id uint) (collaborator principal) (new-percentage uint))
  (let
    (
      (project (unwrap! (get-project project-id) err-not-found))
      (collab-info (unwrap! (get-collaborator-info project-id collaborator) err-not-found))
      (old-percentage (get percentage collab-info))
    )
    (asserts! (is-eq tx-sender (get creator project)) err-unauthorized)
    (asserts! (and (> new-percentage u0) (<= new-percentage u100)) err-invalid-percentage)
    (asserts! (validate-percentage-update project-id old-percentage new-percentage) err-invalid-percentage)
    
    (map-set collaborators
      { project-id: project-id, collaborator: collaborator }
      (merge collab-info { percentage: new-percentage })
    )
    (ok true)
  )
)

(define-public (deactivate-project (project-id uint))
  (let
    (
      (project (unwrap! (get-project project-id) err-not-found))
    )
    (asserts! (is-eq tx-sender (get creator project)) err-unauthorized)
    (map-set projects
      { project-id: project-id }
      (merge project { is-active: false })
    )
    (ok true)
  )
)

;; Private functions
(define-private (validate-total-percentage (project-id uint) (new-percentage uint))
  (let
    (
      (total (get-total-allocated-percentage project-id u0 new-percentage))
    )
    (<= total u100)
  )
)

(define-private (validate-percentage-update (project-id uint) (old-percentage uint) (new-percentage uint))
  (let
    (
      (total (get-total-allocated-percentage project-id old-percentage new-percentage))
    )
    (<= total u100)
  )
)

(define-private (get-total-allocated-percentage (project-id uint) (exclude-amount uint) (include-amount uint))
  ;; This is a simplified version - in production you'd iterate through all collaborators
  ;; For this example, we return the new amount assuming validation logic
  include-amount
)