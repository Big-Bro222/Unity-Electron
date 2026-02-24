using UnityEngine;

namespace Project.Unity
{
    public class CubeMovementController : MonoBehaviour
    {
        [Header("Movement Settings")]
        [SerializeField] private float moveSpeed = 5f;

        private Vector3 _initialPosition;
        private Quaternion _initialRotation;

        private void Awake()
        {
            // 记录初始状态，用于复位
            _initialPosition = transform.position;
            _initialRotation = transform.rotation;
        }

        private void Update()
        {
            HandleMovement();
            HandleReset();
        }

        private void HandleMovement()
        {
            float horizontal = 0f;
            float vertical = 0f;

            if (Input.GetKey(KeyCode.LeftArrow))
                horizontal = -1f;

            if (Input.GetKey(KeyCode.RightArrow))
                horizontal = 1f;

            if (Input.GetKey(KeyCode.UpArrow))
                vertical = 1f;

            if (Input.GetKey(KeyCode.DownArrow))
                vertical = -1f;

            Vector3 direction = new Vector3(horizontal, vertical, 0f);

            if (direction != Vector3.zero)
            {
                transform.Translate(direction.normalized * moveSpeed * Time.deltaTime, Space.World);
            }
        }

        private void HandleReset()
        {
            if (Input.GetKeyDown(KeyCode.R))
            {
                transform.position = _initialPosition;
                transform.rotation = _initialRotation;
            }
        }


        public void Enlarge()
        {
            Debug.Log("Perform Enlarge cube action");
            transform.localScale *= 2;
        }

        public void Shrink()
        {
            Debug.Log("Perform Shrink cube action");
            transform.localScale *= 0.5f;
        }
    }
}
